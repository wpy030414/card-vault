# 登录模块规格

## 目标

用 `@homurajs/auth` 统一身份、会话与凭证：支持配置开启 QQ 扫码与通行密钥（WebAuthn）两种登录方式；不再支持账密登录。未登录用户只能看到登录页，除登录相关接口外的数据接口都要求有效会话。用户名仍可在设置页设置，作为展示名显示在头像右侧，并作为 WebAuthn 的 userName。不引入邮箱、手机号等其他身份方式。

## 数据（`@homurajs/auth/tables`）

`sqliteAuthTables` 原样并入 `apps/server/src/schema.ts`：

- `users`：本地身份锚点，`id`、可空唯一 `username`、`nickname`、`avatar_url`、`created_at`、`updated_at`；`cards`、`packs`、`crop_presets`、`login_attempts` 都以外键引用它。
- `passwords`：随 auth 表结构保留，当前已停用账密登录，不读写。
- `oidc_identity_links`：外部身份关联，`(provider, provider_sub)` 唯一。QQ 扫码、QQ OAuth 与开发登录统一用 `provider = 'qq'`，`provider_sub` 沿用旧 `qq_open_id` 格式：
  - 腾讯网页扫码：`qq:<uin>`
  - QQ 互联 OAuth：`<openid>`
  - 开发登录：`dev:local`
- `webauthn_credentials`：通行密钥凭证（credential id、公钥、counter、设备类型、备份状态、显示名、最近使用时间），按用户 1:N，**一个账号可绑定多枚通行密钥**。
- `refresh_tokens`：refresh token 哈希、family、sid、sub、过期与使用时间、profile；支持轮换与复用检测。
- `identity_directory`：预留目录表，当前不写入。
- `user_avatars`：用户上传的自定义头像，`user_id` 主键外键级联删除，`mime`、`data`（BLOB）、`updated_at`；存在时优先于第三方头像，通过带版本号的 `/media/avatar?v=<updated_at>` 返回。

旧数据迁移（`20261214130709_fine_silver_samurai`）：把旧 `users.qq_open_id` 写入 `oidc_identity_links`（provider `qq`），重建 `users` 为 auth 表结构并保留原 `id`、昵称、头像与创建时间，`updated_at = created_at`，`username = NULL`；已有卡片、卡包、裁切模式与登录握手的用户归属不变。旧 `sessions` 表删除，旧会话 Cookie 失效（需重新登录一次）。迁移期间关闭 SQLite 外键，迁移后重新开启。

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `AUTH_QQ_ENABLED` | `1` | QQ 登录（腾讯网页扫码）开关；`QQ_APP_ID/KEY` 另开启可选的 QQ 互联跳转 |
| `AUTH_PASSKEY_ENABLED` | `1` | 通行密钥登录与设置页管理开关 |
| `AUTH_SESSION_SECRET` | 空 | SessionManager HS256 密钥（≥ 32 字符）；留空时在 `DATA_DIR/.auth-secret` 自动生成并持久化 |
| `AUTH_ACCESS_TTL_SEC` | `7200` | access JWT 有效期（秒） |
| `SESSION_DAYS` | `0` | `0` = 永久：refresh Cookie 按浏览器 400 天上限滚动轮换；正数为固定天数 |
| `WEBAUTHN_RP_ID` | 派生 | 通行密钥 RP ID，默认取 `WEBAUTHN_ORIGINS[0]` 的主机名 |
| `WEBAUTHN_ORIGINS` | 派生 | 允许的 origin，逗号分隔；默认 `PUBLIC_URL` 的 origin，非 production 环境附加 Vite 开发地址 |
| `DEV_AUTH` | 空 | `1` 时开启「开发模式直接进入」，仅限本地 |

QQ 或通行密钥至少开启一种（或开启 `DEV_AUTH`），否则启动失败。关闭某方式时对应 SDK 路由不挂载、配置接口返回关闭、前端隐藏入口。不再支持 `AUTH_PASSWORD_ENABLED` / `AUTH_ALLOW_REGISTER` / `AUTH_BOOTSTRAP_*` 等账密配置。

## 会话与接口

会话由 `SessionManager` 管理：

- access：HS256 短 JWT，Cookie `cv_access`（HttpOnly、SameSite=Lax、Secure 随 `PUBLIC_URL` https）。
- refresh：opaque token，Cookie `cv_refresh`，数据库只存 SHA-256；每次刷新原子消费并轮换，非法复用会吊销整族。
- `sessionMiddleware` 挂在 `/api/*` 与 `/media/*`：读取 Cookie（兼容 Bearer），access 过期时用 refresh 透明轮换并重发 Cookie；并发刷新单飞。
- `POST /api/auth/logout` 吊销当前 session 族并清除两个 Cookie。
- 永久模式（`SESSION_DAYS=0`）refresh Cookie 有效期 400 天，每次轮换顺延；固定模式按天计算。

`@homurajs/auth/hono` 与 `@homurajs/auth/webauthn` 路由统一挂在 `/api` 下：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/auth/config` | `qqEnabled`、`qqDirectEnabled`、`passkeyEnabled`、`devAuth`、`publicUrl` |
| POST | `/api/auth/refresh` | 用 refresh Cookie 轮换会话 |
| POST | `/api/auth/logout` | 注销并清除 Cookie |
| POST | `/api/auth/webauthn/register/options` / `register/verify` | 已登录用户注册通行密钥（返回 `challengeKey`）；可重复添加多枚 |
| POST | `/api/auth/webauthn/auth/options` / `auth/verify` | 匿名 discoverable credential 登录；`homura_wa_bind` Cookie 绑定防 CSRF |
| GET | `/api/auth/webauthn/credentials` | 当前用户的通行密钥列表 |
| POST | `/api/auth/webauthn/credentials/rename` / `delete` | 重命名 / 删除通行密钥；删除最后一枚需仍有外部身份（QQ/开发登录） |
| POST | `/api/auth/qq/qr` | 向腾讯取码，返回 token、PNG data URL、过期时间 |
| GET | `/api/auth/qq/qr/:token` | 轮询扫码；成功时创建会话 Cookie |
| POST | `/api/auth/qq/start` 相关 | 可选 QQ 互联跳转登录（需 `QQ_APP_ID/KEY`） |
| POST | `/api/auth/dev/login` | 仅 `DEV_AUTH=1` 可用 |
| GET | `/api/me` | 当前用户（含 `username`）；未登录 401 |
| GET | `/api/account/security` | 当前用户名 |
| PUT | `/api/account/username` | 设置/修改当前账号用户名（唯一，1–40 字符，不含空白）；用于头像右侧展示与 WebAuthn userName |
| PUT | `/api/account/avatar` | 上传/替换当前账号头像；`{ image: { dataUrl, width, height } }`，头像是 JPEG/PNG/WebP data URL，服务端沿用图片解码校验并写入 `user_avatars` |
| GET / HEAD | `/media/avatar?v=<updated_at>` | 返回当前登录用户的自定义头像（需登录，私有长缓存 + ETag）；未上传时 404 |

## 登录方式

### QQ 扫码

- 腾讯网页扫码（ptlogin2）不依赖 QQ 互联应用配置；扫码成功后以 `provider = 'qq'`、`provider_sub = 'qq:<uin>'` 通过 `createDefaultIdentityResolver` 映射本地用户，再用 `SessionManager.createSession` 签发会话。
- 昵称默认 `QQ <uin 后四位>`，头像使用 `https://q1.qlogo.cn/g?b=qq&nk=<uin>&s=100`；登录时同步昵称/头像到本地用户。
- `login_attempts` 保存 `qrsig`、`ptqrtoken`、`qq_uin`；`ptuiCB` 返回码 0/65/66/67 按原状态机处理。
- 可选 QQ 互联 OAuth 回调同样经身份解析器映射并创建会话。

### 通行密钥

- `WebAuthProvider` + `createDrizzleWebauthnCredentialStore`，`residentKey: 'required'`、`userVerification: 'preferred'`，challenge 存在进程内 TTL-KV（5 分钟一次性消费）。
- 注册需已登录；登录为无用户名 discoverable credential，无需输入账号。
- 前端使用 `@simplewebauthn/browser` 的 `startRegistration` / `startAuthentication`。
- 同一账号支持绑定多枚通行密钥（不同设备/认证器各一枚），设置页列表展示每枚凭证并支持重命名、删除。
- 删除最后一枚凭证前，`allowDeleteLastCredential` 检查该用户仍有外部身份（QQ/开发登录），否则返回 409 `last_credential`。

## 界面

- 登录页是一张 `GlassCard`，标题随当前方式变化（「使用 QQ 登录 CardVault」/「使用通行密钥登录 CardVault」），下方用 `GlassTabs` 切换已启用的登录方式（QQ / 通行密钥）；只启用一种时不显示切换条。不再有账密面板。
- QQ 面板：二维码、状态与刷新按钮不变。通行密钥面板：说明与「使用通行密钥登录」按钮，不支持 WebAuthn 的浏览器禁用并提示。
- `DEV_AUTH=1` 时显示 `DEV 本地模式` 角标与「开发模式直接进入」按钮，任何方式下都可用。
- 设置页账号 Card（`.settings-profile`）：头像左侧，头像右侧**只显示用户名**（未设置时回退昵称）；用户名修改与退出登录都收编为账号卡右侧的玻璃图标按钮。点击头像（右下角带小图片角标）选择图片即可更换头像：前端取图片中心正方形并缩为 256px JPEG 后上传，成功后账号卡立即显示新头像；上传失败用 toast 提示，不改变原头像。退出登录使用 Liquid Glass `GlassDialog`（实色取消 + `GlassButton` 主操作）二次确认。
- 「通行密钥」为独立分组标题，右侧放添加按钮；下方 list card 展示已绑定的多枚通行密钥（名称、添加/最近使用时间、重命名/删除图标按钮）。通行密钥关闭时不显示该分组。
- 「功能」为分组标题，下方包含主题设置（跟随系统/浅色/深色）与自定义裁切模式入口。
- 设置页不显示品牌标题与「收藏匣」分组字样。
- 所有弹窗只能通过界面按钮退出（`GlassDialog` 使用 `dismissible={false}`；自定义面板不响应点击外部与 Esc），所有「取消」按钮为实色 `.dialog-cancel-btn`；通行密钥/用户名弹窗打开时暂不渲染下层通行密钥 list card，账号卡挂 `data-glass-skip`，避免下层 Liquid Glass 干扰上层弹窗。

## 安全

- Cookie：`HttpOnly`、`SameSite=Lax`、`path=/`；`PUBLIC_URL` 为 https 时加 `Secure`。
- 不再提供密码登录与密码写接口；`passwords` 表保留但无读写路径。
- 登录/注册相关接口按 IP 限流（扫码取码 30 次/5 分钟）。
- 会话 token 不原文入库：access JWT 无状态，refresh token 仅存 SHA-256。
- WebAuthn 校验 Origin 与 RP ID，认证 challenge 绑定 HttpOnly Cookie。
- `AUTH_SESSION_SECRET` 或 `DATA_DIR/.auth-secret` 不入库；请勿提交 `.env` 与 `data/`。

## 验收

- 未登录访问 `/api/me`、`/api/cards`、`/api/packs`、`/api/account/security`、`/api/auth/webauthn/credentials`、`/media/*` 均返回 401。
- 开发登录/QQ 登录/通行密钥登录后刷新仍保持会话；退出后 `/api/me` 立即 401。
- refresh Cookie 有效期在永久模式下超过 300 天；删除 `cv_access` 后请求 `/api/me` 会透明续期并重发 Cookie。
- 设置页可设置用户名并显示在头像右侧（只显示用户名）；用户名修改与退出登录均为账号卡右侧图标按钮，退出登录打开 Liquid Glass 确认弹窗。
- 点击设置页头像可选择图片上传，刷新后新头像仍在；未登录访问头像接口返回 401；自定义头像不会被 QQ 登录同步的第三方头像覆盖。
- 同一账号可添加两枚及以上通行密钥并都出现在列表中，注销后可用通行密钥免密登录。
- 登录页没有账密入口；关闭 QQ 或通行密钥后对应入口隐藏且接口不可用。
- 腾讯接口不可用时前端显示错误与刷新按钮，不阻塞页面。
