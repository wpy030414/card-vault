# CardVault

> 私人卡牌收藏 · QQ 扫码登录 · 暖粉拟物界面

CardVault 是一个只属于自己的卡牌收藏匣：用 QQ 扫码、账密或通行密钥开门，把拍下来的卡面自动拉正、收进 SQLite，然后在屏幕平面上像手牌一样铺开、拨动、端详。

## 能做什么

- **多种登录方式（可配置）**：基于 `@homurajs/auth`，默认开启 QQ 扫码、账密与通行密钥（WebAuthn）；可用环境变量分别关闭，可配置初始账密账号或开放自助注册，设置页还能为当前账号绑定用户名/密码与管理通行密钥。
- **自动找卡面**：上传照片后自动寻找画面中最大的近似圆角矩形，透视、倾斜都会被拉正；四角可以手动微调，也可以直接使用整张照片。
- **卡包分册**：像相册一样把卡片收进不同卡包；底部 Liquid Glass tabbar 左侧切换/新建/重命名/删除卡包，中间在「卡片 / 设置」间切换，右侧一键收录新卡。旧卡片自动归入「默认卡包」，刷新后记得上次选择的卡包。
- **自定义裁切模式**：同一拍摄位置的照片只需框一次四角并命名保存；之后在裁切页「整图」右侧点一下，就把同样的相对落点套到新照片上。模式在「设置」页管理。
- **一卡一面或两面**：正面必填，背面可选；端详时轻点卡面即可翻面。
- **屏面手牌环**：当前卡包的卡片排列在屏幕平面上的同一段圆弧里，像一只手捏着扑克牌；快速拨动让牌环转起来，轻点停驻，上滑把某张牌拉到眼前。底部显示当前卡包 chip 与「当前/总数」进度。
- **端详与编辑**：轻点卡面翻面；左上角菜单可以编辑标题、日期与所属卡包（把卡片移动到其他卡包），或删除卡片。
- **设置页**：承接 QQ 头像与昵称，提供「登录与安全」（用户名、密码、通行密钥，末尾为退出登录）与自定义裁切模式入口；退出前仍需二次确认。
- **常驻彩光**：卡面始终覆着一层很淡的镭射彩光；手机转动时，光斑随陀螺仪在卡面上游走。摇一摇会让卡片轻轻变形、彩光变亮。
- **单文件持久化**：所有用户、凭证、会话、卡包、卡片与图片都落在 `DATA_DIR/vault.db` 一个 SQLite 文件里。

## 技术栈

| 层 | 选择 |
| --- | --- |
| 前端 | Vite 8（Rolldown）+ React 19 + TypeScript |
| 样式 | Tailwind CSS v4 + Liquid Glass 控件层，暖粉主题，3D 翻面与 CSS 变量驱动的彩光 |
| 后端 | Hono + `@hono/node-server`，开发时 Node 直接运行 TypeScript，生产用 vp pack 打包 |
| 数据 | `@homurajs/db` + Drizzle ORM + `node:sqlite` |
| 登录 | `@homurajs/auth`（SessionManager + PasswordProvider + WebAuthProvider）与 `@simplewebauthn/browser`；腾讯网页 QQ 扫码（ptlogin2） |
| 构建 | vp（Vite+）：`vp dev` / `vp build` / `vp pack` / `vp check` |
| 测试 | Playwright E2E（真实构建 + 真实 SQLite） |

## 快速开始

要求 Node ≥ 22.18（原生剥离 TypeScript，且需要 `node:sqlite`），`.nvmrc` 钉在 Node 24 LTS；包管理器使用 pnpm，由 vp 依据 lockfile 代理。

构建与检查统一走 vp（Vite+）：先执行 `curl -fsSL https://vite.plus | bash` 安装，再用 `vp install` 安装依赖。

```bash
vp install
cp .env.example .env
pnpm dev
```

- 前端：<http://localhost:5173>
- API：<http://localhost:52188>
- 局域网：Vite 与 API 默认监听 `0.0.0.0`，同一 Wi-Fi 下的手机可以直接打开终端里打印的 Network 地址。

`.env` 里 `DEV_AUTH=1` 会显示「开发模式直接进入」按钮，仅用于本地调试，生产环境务必留空。

### 生产运行

```bash
pnpm build
pnpm start
```

构建后由同一个 Node 进程提供静态资源、`/api` 与 `/media`。

### 常用脚本

```bash
pnpm dev            # API + Vite 同时启动
pnpm check          # 三个 workspace 包的格式、lint 与类型检查
pnpm typecheck      # 三个 workspace 包 + E2E 的类型检查
pnpm build          # vp pack 打包服务端 + vp build 构建前端
pnpm start          # 生产服务器
pnpm test:e2e       # Playwright E2E（自动构建并在 4318 端口起服务）
pnpm db:generate    # 由 apps/server/src/schema.ts 生成 SQLite 迁移
```

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:52188` | 对外站点地址，用于安全 Cookie 与 QQ 回调 |
| `PORT` | `52188` | API 端口 |
| `HOST` | `0.0.0.0` | API 监听地址 |
| `WEB_PORT` | `5173` | Vite 开发端口 |
| `WEB_HOST` | `0.0.0.0` | Vite 监听地址 |
| `VITE_API_TARGET` | 跟随 `PORT` | 开发代理目标 |
| `DEV_AUTH` | 空 | `1` 时开启本地开发登录 |
| `AUTH_QQ_ENABLED` | `1` | 开启 QQ 扫码登录 |
| `AUTH_PASSWORD_ENABLED` | `1` | 开启账密登录与设置页账密管理 |
| `AUTH_PASSKEY_ENABLED` | `1` | 开启通行密钥（WebAuthn）登录与管理 |
| `AUTH_ALLOW_REGISTER` | `0` | `1` 时登录页允许自助注册账密账号 |
| `AUTH_BOOTSTRAP_USERNAME` / `AUTH_BOOTSTRAP_PASSWORD` | 空 | 启动时确保该账密账号存在并设置密码（密码至少 8 位） |
| `AUTH_SESSION_SECRET` | 空 | 会话 HS256 密钥（≥ 32 字符）；留空自动生成到 `DATA_DIR/.auth-secret` |
| `AUTH_ACCESS_TTL_SEC` | `7200` | access JWT 有效期（秒），过期由 refresh Cookie 透明续期 |
| `SESSION_DAYS` | `0` | 登录会话有效期（天），`0` 表示永久（refresh 400 天滚动轮换） |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGINS` | 派生 | 通行密钥 RP ID 与允许 origin（逗号分隔）；默认按 `PUBLIC_URL` 推导 |
| `DATA_DIR` | `./data` | SQLite 与数据文件目录 |
| `QQ_APP_ID` / `QQ_APP_KEY` | 空 | 可选的官方 QQ 互联跳转登录 |

## 目录

```
apps/server/src/           Node HTTP 服务、认证、卡片、SQLite
apps/server/drizzle/       由 schema 生成的 SQLite 迁移
apps/web/src/components/   登录、收藏匣、手牌环、端详、裁切、上传
apps/web/src/lib/          卡面检测、透视裁切、格式化
apps/web/src/hooks/        晃动与陀螺仪
packages/shared/src/       前后端共享的 API 类型与常量
e2e/                       Playwright 用例与测试辅助
docs/                      PRD、架构、决策与模块规格（specs/）
```

## 文档

- [产品需求](docs/PRD.md)
- [架构说明](docs/ARCHITECTURE.md)
- [设计决策](docs/DECISIONS.md)
- [登录模块](docs/specs/module-auth.md)
- [卡片模块](docs/specs/module-cards.md)
- [手牌环与端详](docs/specs/module-ring.md)
- [卡面检测与裁切](docs/specs/module-crop.md)
- [自定义裁切模式](docs/specs/module-crop-presets.md)
- [卡包模块](docs/specs/module-packs.md)

## 数据与隐私

- 图片以 BLOB 存在 `cards` 表，通过带登录校验的 `/media/:cardId/:side` 输出。
- 认证统一走 `@homurajs/auth`：账密用 scrypt 哈希；通行密钥只存公钥与 counter；会话为短期 HS256 access JWT（`cv_access`）与数据库只存 SHA-256 的轮换 refresh token（`cv_refresh`），Cookie 均为 HttpOnly + SameSite=Lax；退出登录立即吊销当前会话族。
- QQ 身份由腾讯登录服务确认，服务端不保存 QQ 密码；在 `oidc_identity_links` 中以 provider `qq` 关联本地用户。
- 删除卡片会同时删除正反面图片与会话外的所有关联数据。

## 已知边界

- 腾讯网页扫码属于公开网页登录通道，接口可能随腾讯调整而变化；若不可用，可改用可选的官方 QQ 互联参数。
- 通行密钥要求浏览器处于安全上下文（HTTPS 或 localhost），RP ID 必须与访问域名匹配；局域网 IP 访问时请配置 `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGINS`。
- 彩光在 iOS 上会在首次触碰卡面时申请 DeviceOrientation 权限；Android 通常直接可用。
- 相机直出的 HEIC 若浏览器无法解码，需要先在相册中导出为 JPEG。
