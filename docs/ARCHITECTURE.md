# CardVault 架构

## 1. 总览

仓库采用 pnpm workspace，分为 `apps/server`、`apps/web` 与 `packages/shared` 三个包。

```
浏览器（React 19，vp build 产物）
  │  /api/*、/media/*
  ▼
Hono（@hono/node-server，开发时 Node 直接执行 TS，生产由 vp pack 打包）
  ├─ auth.ts      QQ 扫码 / 会话 / 开发登录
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
| `users` | `id`、`qq_open_id` 唯一、`nickname`、`avatar_url` | QQ 号是唯一身份 |
| `sessions` | `id`（token 哈希）、`user_id`、`expires_at` | HttpOnly Cookie 只保存原始 token |
| `login_attempts` | `token`、`mode`、`status`、`qrsig`、`ptqrtoken`、`qq_uin` | 扫码会话，10 分钟过期 |
| `cards` | 标题、日期、`pack_id` 所属卡包、`holo` 镀层标记、正面/背面 mime、尺寸、BLOB | 图片与元数据同表，删除级联 |
| `packs` | `id`、`user_id`、`name`、`created_at` | 卡包（相册），按用户级联删除；每个用户至少保留一个 |
| `crop_presets` | `name`、`quad`（归一化四角 JSON）、`created_at` | 自定义裁切模式，按用户级联删除 |

会话默认永久（`SESSION_DAYS=0`，Cookie 400 天滚动续期）；登录尝试 10 分钟；图片最大 8MB，请求体最大 24MB。

## 3. 登录流程（腾讯网页扫码）

1. 浏览器 `POST /api/auth/qq/qr`。
2. 服务端请求 `ssl.ptlogin2.qq.com/ptqrshow`，从 `Set-Cookie` 取出 `qrsig`，计算 `ptqrtoken = hash33(qrsig)`，把 PNG 转成 data URL 返回；数据库保存扫码会话。
3. 浏览器轮询 `GET /api/auth/qq/qr/:token`。
4. 服务端带 `qrsig` 请求 `ptqrlogin`，解析 `ptuiCB`：
   - `65` 过期；
   - `66/67` 等待/已扫码；
   - `0` 成功，从跳转 URL 提取 `uin`。
5. 以 `qq:<uin>` upsert 用户，创建会话，返回 `Set-Cookie: cv_session=...`（HttpOnly、SameSite=Lax、生产环境 Secure）。

官方 QQ 互联 OAuth 保留为可选后备，不影响扫码通道。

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
- 叠放按槽位从左到右，右侧牌压住左侧牌；不强制中心牌在最上层，被遮住时可以点击露出的部分。
- 槽位边界落在最外侧牌外半格：牌离开扇面时沿弧线继续滑出并在半张牌的距离内淡出。
- 惯性用指数摩擦并夹在两端范围内，停驻用四次缓出吸附到 `step` 的整数倍。

## 5. 编辑与删除

- `PATCH /api/cards/:id` 只更新标题与日期；校验与创建一致。
- 端详左上角菜单提供编辑/删除；编辑用轻量弹窗，删除先确认，再播放缩小淡出动画。
- 端详屏幕左右两侧提供上一张/下一张玻璃按钮，按当前卡包列表顺序切换；到列表两端时禁用。
- 设置页承接 QQ 头像昵称与「收藏匣」内容（自定义裁切模式、退出登录）；退出仍需二次确认。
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

- API 不校验 Origin：会话 Cookie 为 `SameSite=Lax` + `HttpOnly`，跨站写请求不会携带凭据；登录取码接口另有按 IP 限流。这样同一服务经 localhost、局域网 IP 或域名访问都不会被误判。
- 登录接口按 IP 限流；Cookie 使用哈希后的会话 token。
- 静态资源路径规范化，禁止越出 `apps/server/dist/client`。
- 响应带 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等头。
- 图片读取校验 `userId`，避免横向越权。

## 9. 卡包、底部导航与设置页

- `packs` 表保存卡包元数据，`cards.pack_id` 外键指向所属卡包（`ON DELETE CASCADE`）。迁移只新增可空列以兼容已有数据；服务端在首次读取卡包/卡片或创建卡片时通过内存合并的 `ensureDefaultPack(userId)` 创建「默认卡包」，并把 `pack_id IS NULL` 的旧卡片迁入，避免并发请求建出重复默认卡包。
- 卡包接口：`GET /api/packs` 返回按创建时间排序的卡包及各自卡片数；`POST /api/packs`、`PATCH /api/packs/:id` 校验名称 1–24 字符；`DELETE /api/packs/:id` 拒绝删除最后一个卡包，并连同包内卡片一起删除。`GET /api/cards` 支持 `?packId=` 过滤，`POST /api/cards` 接受 `packId`，省略时落入默认卡包。
- 前端始终按当前卡包过滤本地卡片元数据；当前卡包 id 存在 `localStorage`，无效时回退到列表中的第一个卡包。切换卡包会重新挂载手牌环，从该卡包第一张开始展示。
- 底部 `BottomTabbar` 由三个同高（48px）的 Liquid Glass 控件组成：左侧 `GlassButton`（图标按钮，打开卡包管理）、中间 `GlassTabs`（`卡片 | 设置` 分段）、右侧玫瑰色 `GlassButton`（`+`，打开收录面板）；间距 8px，玻璃仍只落在控件上。端详打开时 tabbar 不渲染。
- 卡包管理使用普通 `.panel` 面板与玻璃控件：顶部新建输入 + 按钮，列表行显示卡包图标、名称、卡片数与当前标记，行尾为重命名/删除图标按钮；重命名与删除确认走 `GlassDialog`。
- 设置页 `SettingsScreen` 是普通可滚动页面，吸收原顶栏右侧的头像、昵称与收藏匣入口；顶栏右侧仅保留当前卡包名称标签。
