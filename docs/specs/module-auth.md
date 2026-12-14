# 登录模块规格

## 目标

用 `@homurajs/auth` 统一身份、会话与凭证：支持配置开启 QQ 扫码、账密与通行密钥（WebAuthn）三种登录方式；未登录用户只能看到登录页，除登录相关接口外的数据接口都要求有效会话。不引入邮箱、手机号等其他身份方式。

## 数据（`@homurajs/auth/tables`）

`sqliteAuthTables` 原样并入 `apps/server/src/schema.ts`：

- `users`：本地身份锚点，`id`、可空唯一 `username`、`nickname`、`avatar_url`、`created_at`、`updated_at`；`cards`、`packs`、`crop_presets`、`login_attempts` 都以外键引用它。
- `passwords`：`user_id` 主键，`password_hash` 为 `$scrypt$...`（scrypt N=16384/r=8/p=1），随用户 1:1 保存。
- `oidc_identity_links`：外部身份关联，`(provider, provider_sub)` 唯一。QQ 扫码、QQ OAuth 与开发登录统一用 `provider = 'qq'`，`provider_sub` 沿用旧 `qq_open_id` 格式：
  - 腾讯网页扫码：`qq:<uin>`
  - QQ 互联 OAuth：`<openid>`
  - 开发登录：`dev:local`
- `webauthn_credentials`：通行密钥凭证（credential id、公钥、counter、设备类型、备份状态、显示名、最近使用时间），按用户 1:N。
- `refresh_tokens`：refresh token 哈希、family、sid、sub、过期与使用时间、profile；支持轮换与复用检测。
- `identity_directory`：预留目录表，当前不写入。

旧数据迁移（`20261214130709_fine_silver_samurai`）：把旧 `users.qq_open_id` 写入 `oidc_identity_links`（provider `qq`），重建 `users` 为 auth 表结构并保留原 `id`、昵称、头像与创建时间，`updated_at = created_at`，`username = NULL`；已有卡片、卡包、裁切模式与登录握手的用户归属不变。旧 `sessions` 表删除，旧会话 Cookie 失效（需重新登录一次）。迁移期间关闭 SQLite 外键，迁移后重新开启。

## 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `AUTH_QQ_ENABLED` | `1` | QQ 登录（腾讯网页扫码）开关；`QQ_APP_ID/KEY` 另开启可选的 QQ 互联跳转 |
| `AUTH_PASSWORD_ENABLED` | `1` | 账密登录与设置页账密管理开关 |
| `AUTH_PASSKEY_ENABLED` | `1` | 通行密钥登录与设置页管理开关 |
| `AUTH_ALLOW_REGISTER` | `0` | 登录页是否允许自助注册账密账号 |
| `AUTH_BOOTSTRAP_USERNAME` / `AUTH_BOOTSTRAP_PASSWORD` | 空 | 可选：启动时确保该用户名账号存在并设置密码（密码至少 8 位；已有密码不覆盖） |
| `AUTH_SESSION_SECRET` | 空 | SessionManager HS256 密钥（≥ 32 字符）；留空时在 `DATA_DIR/.auth-secret` 自动生成并持久化 |
| `AUTH_ACCESS_TTL_SEC` | `7200` | access JWT 有效期（秒） |
| `SESSION_DAYS` | `0` | `0` = 永久：refresh Cookie 按浏览器 400 天上限滚动轮换；正数为固定天数 |
| `WEBAUTHN_RP_ID` | 派生 | 通行密钥 RP ID，默认取 `WEBAUTHN_ORIGINS[0]` 的主机名 |
| `WEBAUTHN_ORIGINS` | 派生 | 允许的 origin，逗号分隔；默认 `PUBLIC_URL` 的 origin，非 production 环境附加 Vite 开发地址 |
| `DEV_AUTH` | 空 | `1` 时开启「开发模式直接进入」，仅限本地 |

三种登录方式至少开启一种（或开启 `DEV_AUTH`），否则启动失败。关闭某方式时对应 SDK 路由不挂载、配置接口返回关闭、前端隐藏入口。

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
| GET | `/api/auth/config` | `qqEnabled`、`qqDirectEnabled`、`passwordEnabled`、`allowRegister`、`passkeyEnabled`、`devAuth`、`publicUrl` |
| POST | `/api/auth/password/register` | 账密自助注册（仅 `AUTH_ALLOW_REGISTER=1`）；下发会话 Cookie |
| POST | `/api/auth/password/login` | 账密登录；用户名或密码错误统一 401 |
| POST | `/api/auth/password/change` | SDK 修改密码（需登录）；成功后吊销会话并要求重新登录 |
| POST | `/api/auth/password/delete` | SDK 删除密码（需登录） |
| POST | `/api/auth/refresh` | 用 refresh Cookie 轮换会话 |
| POST | `/api/auth/logout` | 注销并清除 Cookie |
| POST | `/api/auth/webauthn/register/options` / `register/verify` | 已登录用户注册通行密钥（返回 `challengeKey`） |
| POST | `/api/auth/webauthn/auth/options` / `auth/verify` | 匿名 discoverable credential 登录；`homura_wa_bind` Cookie 绑定防 CSRF |
| GET | `/api/auth/webauthn/credentials` | 当前用户的通行密钥列表 |
| POST | `/api/auth/webauthn/credentials/rename` / `delete` | 重命名 / 删除通行密钥；删除最后一枚需仍有密码或外部身份 |
| POST | `/api/auth/qq/qr` | 向腾讯取码，返回 token、PNG data URL、过期时间 |
| GET | `/api/auth/qq/qr/:token` | 轮询扫码；成功时创建会话 Cookie |
| POST | `/api/auth/qq/start` 相关 | 可选 QQ 互联跳转登录（需 `QQ_APP_ID/KEY`） |
| POST | `/api/auth/dev/login` | 仅 `DEV_AUTH=1` 可用 |
| GET | `/api/me` | 当前用户（含 `username`）；未登录 401 |
| GET | `/api/account/security` | 当前用户名与是否已设置密码 |
| PUT | `/api/account/username` | 设置/修改当前账号用户名（唯一，1–40 字符，不含空白） |
| PUT | `/api/account/password` | 为当前账号设置或修改密码（≥ 8 位；已有密码需当前密码）；成功后吊销旧 refresh 会话并为当前设备换发新会话 |

## 登录方式

### QQ 扫码

- 腾讯网页扫码（ptlogin2）不依赖 QQ 互联应用配置；扫码成功后以 `provider = 'qq'`、`provider_sub = 'qq:<uin>'` 通过 `createDefaultIdentityResolver` 映射本地用户，再用 `SessionManager.createSession` 签发会话。
- 昵称默认 `QQ <uin 后四位>`，头像使用 `https://q1.qlogo.cn/g?b=qq&nk=<uin>&s=100`；登录时同步昵称/头像到本地用户。
- `login_attempts` 保存 `qrsig`、`ptqrtoken`、`qq_uin`；`ptuiCB` 返回码 0/65/66/67 按原状态机处理。
- 可选 QQ 互联 OAuth 回调同样经身份解析器映射并创建会话。

### 账密

- `PasswordProvider` + `createDrizzlePasswordStore`，scrypt 哈希、时序均衡防枚举。
- 配置了 `AUTH_BOOTSTRAP_*` 时启动即确保账号与密码；设置页可为当前账号设置用户名/密码，把账密绑定到同一本地用户（已收藏的卡片不丢）。
- `AUTH_ALLOW_REGISTER=1` 时登录页账密面板出现注册模式，注册后直接登录。
- 密码至少 8 位；用户名唯一，非法或未设置用户名时写接口返回明确错误。

### 通行密钥

- `WebAuthProvider` + `createDrizzleWebauthnCredentialStore`，`residentKey: 'required'`、`userVerification: 'preferred'`，challenge 存在进程内 TTL-KV（5 分钟一次性消费）。
- 注册需已登录；登录为无用户名 discoverable credential，无需输入账号。
- 前端使用 `@simplewebauthn/browser` 的 `startRegistration` / `startAuthentication`。
- 删除最后一枚凭证前，`allowDeleteLastCredential` 检查该用户仍有密码或外部身份（QQ/开发登录），否则返回 409 `last_credential`。

## 界面

- 登录页是一张 `GlassCard`，标题随当前方式变化（如「使用 QQ 登录 CardVault」），下方用 `GlassTabs` 切换已启用的登录方式（QQ / 账密 / 通行密钥）；只启用一种时不显示切换条。
- QQ 面板：二维码、状态与刷新按钮不变。账密面板：用户名/密码输入（`GlassInput`）、主按钮登录、`AUTH_ALLOW_REGISTER=1` 时提供注册切换。通行密钥面板：说明与「使用通行密钥登录」按钮，不支持 WebAuthn 的浏览器禁用并提示。
- `DEV_AUTH=1` 时显示 `DEV 本地模式` 角标与「开发模式直接进入」按钮，任何方式下都可用。
- 设置页「登录与安全」分组（仅当账密或通行密钥开启时出现）：
  - 用户名行：显示当前用户名或未设置，提供设置/修改弹窗。
  - 密码行：显示是否已设置，提供设置/修改弹窗（修改需当前密码，新密码两次确认）；未设置用户名时禁用密码设置并提示先设置用户名。
  - 通行密钥行与列表：数量、名称、添加时间/最近使用时间；支持添加、重命名、删除（删除二次确认）。
  - 面板末尾以分隔线隔开「退出登录」，点击后仍需在 `alertdialog` 中二次确认。
- 设置页不显示品牌标题与「收藏匣」分组字样；头像昵称、自定义裁切模式入口保留。

## 安全

- Cookie：`HttpOnly`、`SameSite=Lax`、`path=/`；`PUBLIC_URL` 为 https 时加 `Secure`。
- 密码 scrypt 哈希；登录/注册接口按 IP 限流（登录 30 次/5 分钟、注册 10 次/5 分钟，扫码取码 30 次/5 分钟）。
- 不再把会话 token 原文存库：access JWT 无状态，refresh token 仅存 SHA-256。
- 修改/设置密码吊销该用户全部 refresh token，并为当前请求签发新会话。
- WebAuthn 校验 Origin 与 RP ID，认证 challenge 绑定 HttpOnly Cookie。
- `AUTH_SESSION_SECRET` 或 `DATA_DIR/.auth-secret` 不入库；请勿提交 `.env` 与 `data/`。

## 验收

- 未登录访问 `/api/me`、`/api/cards`、`/api/packs`、`/api/account/security`、`/api/auth/webauthn/credentials`、`/media/*` 均返回 401。
- 开发登录/QQ 登录/账密登录/通行密钥登录后刷新仍保持会话；退出后 `/api/me` 立即 401。
- refresh Cookie 有效期在永久模式下超过 300 天；删除 `cv_access` 后请求 `/api/me` 会透明续期并重发 Cookie。
- 配置的账密账号可登录；错误密码返回 401；开启注册时可在登录页注册并进入。
- 已登录账号可在设置页设置用户名与密码、注销后用同一账号密码登录且用户 id 不变。
- 可在设置页添加/重命名/删除通行密钥，注销后用通行密钥免密登录。
- 关闭某登录方式后登录页不显示该入口、对应接口不可用。
- 腾讯接口不可用时前端显示错误与刷新按钮，不阻塞页面。
