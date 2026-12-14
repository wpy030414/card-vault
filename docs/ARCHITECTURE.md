# CardVault 架构

## 1. 总览

仓库采用 pnpm workspace，分为 `apps/server`、`apps/web` 与 `packages/shared` 三个包。

```
浏览器（React 19，vp build 产物）
  │  /api/*、/media/*
  ▼
Hono（@hono/node-server，开发时 Node 直接执行 TS，生产由 vp pack 打包）
  ├─ auth.ts      @homurajs/auth 会话/WebAuthn + QQ 扫码 + 开发登录
  ├─ account.ts   当前账号用户名设置
  ├─ packs.ts     卡包 CRUD 与默认卡包补齐
  ├─ cards.ts     卡片与图片 BLOB
  ├─ http.ts      JSON、Cookie、限流辅助
  └─ db.ts        @homurajs/db + node:sqlite + 迁移
        │
        ▼
   DATA_DIR/vault.db（WAL）
```

开发时 Vite 监听 `0.0.0.0:5173`，把 `/api`、`/media` 代理到 API；生产时同一个 Node 进程同时提供 `apps/server/dist/client` 静态资源与接口。

路由由 Hono 声明式注册，安全响应头、错误映射、限流、静态资源与 SPA 回退集中在 `index.ts` 与 `http.ts`；认证与业务逻辑仍保持独立模块。

构建与检查由 vp（Vite+）统一驱动：前端 `vp dev` / `vp build`，服务端 `vp pack`（tsdown，ESM，`dist/index.js`），`vp check` 一次完成格式化、lint 与类型检查。`@cardvault/shared` 以 TS 源码直引，并由 `deps.alwaysBundle` 的正则匹配把 `@cardvault/shared/*` 全部内联，生产 bundle 自包含；`pnpm-workspace.yaml` 的 catalog 把 `vite` 固定到 `@voidzero-dev/vite-plus-core`，保证 `@vitejs/plugin-react` 的 peer 解析一致。

前端样式由 Tailwind CSS v4（`@tailwindcss/vite`）与 Liquid Glass 控件层组成：`apps/web/src/components/liquid-glass/` 原样复制上游组件，行为来自 `@ui-sdk/core` 与 `@ui-sdk/react`；`styles/tailwind.css` 定义主题 token，各模块 CSS 负责面板、手牌环、裁切与端详布局。玻璃只用于控件与对话框/内容卡，面板保持普通底色（见 D21）。

## 2. 数据模型

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id`、可空唯一 `username`、`nickname`、`avatar_url`、`created_at`、`updated_at` | homurajs/auth 本地身份锚点；卡片、卡包、裁切模式都引用其 `id` |
| `passwords` | `user_id` 主键、`password_hash`（scrypt） | 随 auth 表结构保留，当前已停用账密登录，不再读写 |
| `oidc_identity_links` | `user_id`、`provider`、`provider_sub`、`raw_profile` | 外部身份关联；QQ 扫码/QQ OAuth/开发登录统一为 provider `qq` |
| `webauthn_credentials` | credential `id`、`user_id`、`public_key`、`counter`、`device_type`、`backed_up`、`display_name`、`last_used_at` | 通行密钥凭证，1:N 用户 |
| `refresh_tokens` | `token_hash`、`family_id`、`sid`、`sub`、`expires_at`、`used_at`、`profile` | homurajs/auth 会话续期表（rotate + family 吊销） |
| `identity_directory` | `provider`、`sub`、`name`、`raw` | homurajs/auth 预留目录表，当前不用 |
| `login_attempts` | `token`、`mode`、`status`、`qrsig`、`ptqrtoken`、`qq_uin` | 扫码/跳转登录握手，10 分钟过期 |
| `cards` | 标题、日期、`pack_id` 所属卡包、`holo` 镀层标记、正面/背面 mime、尺寸、BLOB | 图片与元数据同表，删除级联 |
| `packs` | `id`、`user_id`、`name`、`created_at` | 卡包（相册），按用户级联删除；每个用户至少保留一个 |
| `crop_presets` | `name`、`quad`（归一化四角 JSON）、`created_at` | 自定义裁切模式，按用户级联删除 |

会话由 `SessionManager` 管：短期 access JWT（`cv_access`，默认 2 小时）与可轮换 opaque refresh（`cv_refresh`，默认永久模式按 400 天滚动）；登录尝试 10 分钟；图片最大 8MB，请求体最大 24MB。旧自管 `sessions` 表在迁移中删除，旧的 `qq_open_id` 转为 `oidc_identity_links` 并保留用户 id；旧会话失效需重新登录。

## 3. 认证与会话（@homurajs/auth）

- **表与 Store**：`schema.ts` 原样并入 `sqliteAuthTables`；`initAuth()` 在 `initDb()` 之后用 `createDrizzle{User,Session,OidcLink,WebauthnCredential}Store` 构造 `SessionManager`、`WebAuthProvider` 与 `createDefaultIdentityResolver`（不再构造 `PasswordProvider`，也不挂载账密路由）。
- **中间件与路由**：`sessionMiddleware` 挂在 `/api/*` 与 `/media/*`，校验 access Cookie（兼容 Bearer），过期时用 refresh Cookie 透明轮换并重发，并发刷新单飞。`createAuthRoutes` 挂在 `/api`，只提供 `/api/auth/refresh` 与 `/api/auth/logout`；`createWebAuthnRoutes`（通行密钥开启时）挂在 `/api`，提供 `/api/auth/webauthn/*`；挑战 Cookie 路径设为 `/api/auth/webauthn`。
- **账号接口**：`GET /api/account/security`（用户名）与 `PUT /api/account/username`（设置展示用户名）；用户名不再是登录凭据，显示在设置页账号卡头像右侧，并作为 WebAuthn 的 userName。
- **配置**：`AUTH_QQ_ENABLED`、`AUTH_PASSKEY_ENABLED` 独立开关（默认开），至少开启一种或 `DEV_AUTH`；`AUTH_SESSION_SECRET` 至少 32 字符，缺省在 `DATA_DIR/.auth-secret` 生成并持久化；`AUTH_ACCESS_TTL_SEC` 默认 7200，`SESSION_DAYS=0` 时 refresh TTL 为 400 天；`WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGINS` 缺省按 `PUBLIC_URL` 推导（非 production 附带开发端口）。
- **QQ 扫码**：
  1. 浏览器 `POST /api/auth/qq/qr`；服务端请求 `ssl.ptlogin2.qq.com/ptqrshow`，保存 `qrsig` 与 `ptqrtoken = hash33(qrsig)`，返回 PNG data URL。
  2. 浏览器轮询 `GET /api/auth/qq/qr/:token`；服务端带 `qrsig` 请求 `ptqrlogin`，`ptuiCB` 返回 65/66/67/0。
  3. 成功时取出 `uin`，用 `provider = 'qq'`、`provider_sub = 'qq:<uin>'` 交给 `identityResolver` 找/建本地用户并同步昵称头像，再用 `SessionManager` 创建会话，下发 `cv_access`/`cv_refresh` Cookie。
- **可选 QQ 互联 OAuth**：`QQ_APP_ID/QQ_APP_KEY` 配置后提供 `/api/auth/direct`、`/api/auth/qq/start|callback`；回调换取 openid 后以 `provider_sub = openid` 走同一身份解析器。
- **开发登录**：`DEV_AUTH=1` 时 `POST /api/auth/dev/login` 以 `provider_sub = dev:local` 解析本地用户并签发会话，与旧数据保持同一用户。
- **通行密钥**：`WebAuthProvider` 使用 `residentKey: 'required'`，challenge 存进程内 TTL-KV；注册要求已登录，登录为 discoverable credential，匿名 challenge 绑定 HttpOnly `homura_wa_bind` Cookie；同一账号可绑定多枚凭证（`webauthn_credentials` 1:N）；删除最后一枚凭证前检查是否还有外部身份（QQ/开发登录）。

## 4. 手牌环几何

牌心位于以 `(50% , pivotY)` 为圆心、半径 `R` 的圆上；每张牌再绕自身中心旋转相同角度，因此牌面始终平行于屏幕：

```
cardAngle = (index - position) * step
transform = rotate(cardAngle) translateY(-R) scale(s)
```

- 列表按卡片日期倒序线性排列；`position = -angle / step` 是居中卡片的序号，范围 `[0, count-1]`，到达首尾即停止，不循环回绕。
- `pivotY ≈ 97%` 视口高度，圆心落在屏幕下缘之外，弧线从下方把大牌托起来。
- `R` 由「顶边留白 + 卡高」反推；桌面约 520px，手机约 450px，让卡面尽可能大。
- `step` 由目标扇面跨度推导：桌面约 96°，窄屏约 30°；牌少时张得更开，范围 10°–26°。
- 可视槽位：窄屏 5、桌面 7（取奇数保证居中卡片两侧对称，卡宽最大 300px）；窗口外的卡片隐藏，不跨端出现。
- 视觉叠放以列表顺序为准：越靠前（卡片日期越晚）的卡片 z-index 越高，压住后面的卡片；不按槽位或居中位置改变叠放，因此最新卡片始终在最上层。
- 槽位边界落在最外侧牌外半格：牌离开扇面时沿弧线继续滑出并在半张牌的距离内淡出。
- 惯性用指数摩擦并夹在两端范围内，停驻用四次缓出吸附到 `step` 的整数倍。
- 选中卡片时先进入 dismissing 状态：选中槽位置顶保持不动，其余槽位用独立的 `translate/rotate` CSS 动画错峰向下坠落；等待动画完成后才调用 `onExamine` 进入端详，`origin` 取选中卡当时的位置用于共享元素过渡。
- 快速浏览右上角有筛选按钮（`GlassButton`），有日期筛选时用玫瑰主题色 tinted 玻璃，否则白色玻璃；筛选弹窗用 `GlassDialog`（`dismissible={false}`）输入起止日期，App 用 `dateFilter` 过滤当前卡包列表并联动手牌环进度与端详前后切换。

## 5. 编辑与删除

- `PATCH /api/cards/:id` 只更新标题与日期；校验与创建一致。
- 端详左上角菜单提供编辑/删除；编辑用轻量弹窗，删除先确认，再播放缩小淡出动画。
- 端详屏幕左右两侧提供上一张/下一张玻璃按钮，按当前卡包列表顺序切换；到列表两端时禁用。
- 设置页账号卡展示头像、右侧只显示用户名与编辑/退出登录图标按钮；「通行密钥」为标题级分组（标题右侧添加按钮），下方 list card 展示多枚通行密钥；「功能」标题下包含主题分段控件（`GlassTabs`：跟随系统/浅色/深色）与自定义裁切模式入口；不显示「收藏匣」标题。退出登录使用 Liquid Glass 确认弹窗（实色取消 + 玻璃主按钮）二次确认。
- 主题：`ThemeMode` 存入 `localStorage`（`cardvault.theme`）；`lib/theme.ts` 将解析后的 light/dark 写入 `html[data-theme]` 与 `color-scheme`，跟随系统时监听 `prefers-color-scheme`。Tailwind v4 的 `dark` variant 通过 `@custom-variant dark` 绑定到 `[data-theme='dark']`，Liquid Glass 引擎依据 `color-scheme` 自动切换明暗玻璃；`styles/theme.css` 覆盖暗色背景、面板、卡片页、端详、弹窗与表单控件等硬编码颜色。
- 牌山 → 端详使用共享元素过渡：记录源卡的中心、未旋转宽高与角度，端详卡从该位置旋转、平移、缩放到位。

## 6. 卡面检测与拉正

1. 画布缩放到最长边 2400px，铺白底。
2. 缩到 480px 做灰度 + Sobel，取高分位阈值、膨胀、8 连通域。
3. 每个候选求凸包与旋转卡尺最小外接矩形，按面积/周长覆盖/长宽比打分。
4. 输出四角；失败时回退为内缩 5% 的矩形。
5. 手动调整后，以单位正方形 → 四边形的单应矩阵反向采样，双线性插值、白底合成，输出最长边 1600px 的 JPEG。
6. 自定义裁切模式保存归一化四角；裁切页点击模式时直接替换当前四角，再走同一套拉正流程。模式本身不保存照片。

## 7. 端详与彩光

- `.examine-card-shell` 用 CSS 3D 做翻面；指针移动写入 `--rx/--ry`。
- `useMotionSensors`：
  - `devicemotion` 加速度差分检测摇一摇；
  - `deviceorientation` 的 `gamma/beta` 归一化为 `--hx/--hy/--hue`，低通平滑；
  - iOS 13+ 通过 `requestPermission()` 在用户手势中申请。
- 彩光层只在 `cards.holo = 1` 时渲染，随 `.examine-flip` 一起翻面；`is-holo` 仅在开启镀层后由摇一摇/点按触发临时增强。
- 桌面无触摸设备不做体感申请，改为鼠标位置驱动光斑。

## 8. 安全与边界

- API 不校验 Origin：会话 Cookie 为 `SameSite=Lax` + `HttpOnly`，跨站写请求不会携带凭据；登录/注册与扫码取码接口另有按 IP 限流。WebAuthn 路由单独校验 Origin 与 RP ID，认证 challenge 绑定 HttpOnly Cookie。
- 已移除账密登录与密码读写接口；refresh token 仅存 SHA-256；旧会话表已移除。
- 静态资源路径规范化，禁止越出 `apps/server/dist/client`。
- 响应带 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等头。
- 图片读取校验 `userId`，避免横向越权。

## 9. 卡包、底部导航与设置页

- `packs` 表保存卡包元数据，`cards.pack_id` 外键指向所属卡包（`ON DELETE CASCADE`）。迁移只新增可空列以兼容已有数据；服务端在首次读取卡包/卡片或创建卡片时通过内存合并的 `ensureDefaultPack(userId)` 创建「默认卡包」，并把 `pack_id IS NULL` 的旧卡片迁入，避免并发请求建出重复默认卡包。
- 卡包接口：`GET /api/packs` 返回按创建时间排序的卡包及各自卡片数；`POST /api/packs`、`PATCH /api/packs/:id` 校验名称 1–24 字符；`DELETE /api/packs/:id` 拒绝删除最后一个卡包，并连同包内卡片一起删除。`GET /api/cards` 支持 `?packId=` 过滤，`POST /api/cards` 接受 `packId`，省略时落入默认卡包。
- 前端始终按当前卡包过滤本地卡片元数据；当前卡包 id 存在 `localStorage`，无效时回退到列表中的第一个卡包。切换卡包会重新挂载手牌环，从该卡包第一张开始展示。
- 底部 `BottomTabbar` 由三个同高（48px）的 Liquid Glass 控件组成：左侧 `GlassButton`（图标按钮，打开卡包管理）、中间 `GlassTabs`（`卡片 | 设置` 分段）、右侧玫瑰色 `GlassButton`（`+`，打开收录面板）；间距 8px，玻璃仍只落在控件上。端详打开时 tabbar 不渲染。
- 卡包管理使用普通 `.panel` 面板与玻璃控件：顶部新建输入 + 按钮，列表行显示卡包图标、名称、卡片数与当前标记，行尾为重命名/删除图标按钮；重命名与删除确认走 `GlassDialog`。
- 设置页账号卡展示头像、右侧只显示用户名，以及用户名编辑/退出登录两个玻璃图标按钮；下方「通行密钥」分组标题右侧为添加按钮，list card 展示多枚通行密钥；「功能」分组标题下为自定义裁切模式入口；不显示「收藏匣」标题。退出登录使用 Liquid Glass 确认弹窗（正文 + 实色取消 + 玻璃主按钮），退出仍需二次确认。
- 弹窗交互：所有 `GlassDialog` 传 `dismissible={false}`，自定义 `.sheet-backdrop` 取消点击外部关闭并移除 Esc 处理，只能通过界面按钮退出；所有「取消」按钮用实色 `.dialog-cancel-btn`，不使用 Liquid Glass。
- 玻璃叠层隔离：嵌套弹窗打开时（卡包重命名/删除、裁切模式删除、通行密钥/用户名弹窗）暂不渲染下层面板（`.sheet` 或通行密钥 list card），使其玻璃视图从引擎与折光采样中移除；其余下层内容（如账号卡）挂 `data-glass-skip`，避免下层 Liquid Glass 的光/折射干扰上层弹窗控件。
