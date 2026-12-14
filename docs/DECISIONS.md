# 设计决策

## D1. Vite 8 + React 19，而不是 Next.js

项目是单页、单用户、无 SSR 需求的私人应用。Vite 开发启动快，生产只需静态资源 + 一个 Node 进程；Next.js 的路由、RSC 与服务端渲染能力在这个规模下是额外复杂度。

## D2. Node 原生 HTTP，不引入后端框架

> 已被 D20 取代：后端迁移到 Hono。

路由数量有限（认证 6 条、卡片 4 条、裁切模式 3 条、图片 2 条），用 `node:http` 即可保持依赖最小、启动最快，也便于直接阅读请求链路。代价是需要自己实现 JSON 解析、Cookie 与静态资源服务，这些集中在 `apps/server/src/http.ts` 与 `apps/server/src/index.ts`。

## D3. `@homurajs/db` + Drizzle + `node:sqlite`

满足「所有数据用 `@homurajs/db` 与 `node:sqlite` 持久化」的硬性要求，同时保留迁移、类型与 SQL 能力。SQLite 单文件适合私人收藏；WAL 提升并发读，`busy_timeout` 减少锁冲突。

## D4. 腾讯网页 QQ 扫码，而不是自建 OAuth 应用

用户明确希望走腾讯网页登录、直接拿唯一 QQ 号，避免配置应用凭据。服务端代理 `ptqrshow` / `ptqrlogin`，只保存 `qrsig` 与 `ptqrtoken`。风险是该公开接口可能调整；官方 QQ 互联 OAuth 作为可选后备保留。

## D5. 手牌环在屏幕平面内，而不是 3D 圆柱

用户明确纠正：牌环平面必须与屏幕平行，像人手拿扑克牌。实现为「圆心在下方的大圆弧 + 每张牌绕圆心旋转」，而不是 `rotateY + translateZ` 的 3D 轮播。这样所有卡面都正面朝向用户，叠压关系也更像手牌。

## D6. 固定可视槽位 + 循环队列

如果直接用 `360/n` 的整圆分布，牌少时会只剩一两张可见，牌多时又会挤成一条线。采用「最多 5/7 个可视槽位 + 卡片循环映射」：静止时整扇手牌都在，卡片尽可能大；转动时卡片从两侧隐藏区循环进出，并在边界外半格完成淡出/淡入。

## D7. 彩光常驻且低透明度，陀螺仪驱动

用户希望彩光默认存在但非常淡，并随手机姿态移动光斑。实现为常驻的 `mix-blend-mode: color` 彩带 + 跟随 `--hx/--hy` 的径向光斑；摇一摇只做临时增强，而不是唯一的触发方式。`color` 混合在浅色卡面上仍能显色，避免 `color-dodge` 在亮图上几乎不可见。

## D8. 叠放交给手牌顺序，不强行让中心牌置顶

> 叠放方向已被 D28 调整：视觉上越晚（列表越靠前）的卡片在上层。

中心牌永远置顶需要每帧重排 z-index，既昂贵又会造成卡片跳层。改为按槽位从左到右固定叠放，右侧压左侧；中心牌被遮住是正常的，用户点击露出的部分即可端详。

## D9. 图片以 BLOB 入库

私人应用、单文件备份、数量有限，BLOB 比对象存储更简单，也满足「所有数据持久化在 SQLite」的要求。列表接口只查元数据，避免把图片带进首屏 JSON。

## D10. Playwright E2E 作为验收

E2E 使用真实构建、真实 Node 服务、真实 SQLite 与合成卡面照片，覆盖登录门禁、自动识别拉正、正反面、持久化、删除、拨动/停驻、上滑端详、翻面与彩光。测试端口 4318、数据目录 `.e2e-data`，与开发数据隔离。

## D11. 暖粉拟物主题

用户要求整体配色「多用粉白、温馨可爱、不要商务正式」。主题以奶油白、樱花粉、玫瑰金为基底，标题使用宋体保持精致感，界面使用系统无衬线字体；纸张、和纸胶带、缝线边框与柔和投影构成拟物细节。登录页收敛为一张扫码纸卡。

所有带色相的颜色统一落在 343°–356° 的粉红区间（原 320°–345° 的洋红调会被看成偏紫），低饱和的深色文字同步提高饱和度转为暗玫瑰，浅色纸面保持 B 分量只比 G 高约一个 delta/6，避免发白时重新偏冷。奶油色面板与镀层彩虹光作为暖色对照保留，不参与这一约束。

## D12. 镀层作为每张卡的显式开关

彩光从「所有卡常驻」改为「只有开启镀层的卡才显示」，默认关闭。私人收藏里不同卡片的工艺差异很大，普通卡强行覆一层镭射光会显得失真；把选择权交给收藏者，也让新增/编辑表单多一个可控的外观维度。数据库用 `holo` 整数列（0/1）而不是布尔类型，保持与 SQLite + Drizzle 现有写法一致；迁移带默认值 0，已有卡片自动保持无镀层。

## D13. 端详只认显式关闭，界面默认不可选中

端详是一张卡的阅读态，误触背景就退回牌山会让收藏者丢失正在看的位置，因此只保留右上角关闭按钮与 `Esc` 两条退出路径。

应用整体按「原生质感面板」处理：`html/body` 关闭 `user-select` 与 `-webkit-touch-callout`，只对 `input`、`textarea` 与可编辑元素恢复文本选中。文字是界面的材质而不是可摘取的文档，长按弹出系统选词框会打断端详的沉浸感。
品牌徽记改为一枚卡牌扇形叠放的线描图标：字母缩写在小尺寸下容易糊成一团，也缺乏收藏主题的指向。

## D14. 登录会话默认永久

单用户私人应用的使用频率低，30 天固定过期会造成频繁重扫二维码。会话行默认写入 9999 年的 `expires_at` 哨兵，保持现有 SQL 过期判断不变；Cookie 受浏览器 400 天上限约束，因此每次 `GET /api/me` 都重新下发 400 天 Cookie，常用设备上等价于永久。切换到永久模式时，未过期的旧会话会在启动时一并延长，已登录设备无需重扫。代价是 token 不再自然轮换，泄露后只能通过登出或清空 `sessions` 表失效；如需恢复固定期限，设置 `SESSION_DAYS=30`。

## D15. pnpm workspace 目录形式

为了与 node-mono-starter 的工程形式对齐，仓库改为 `apps/server`、`apps/web`、`packages/shared` 三包：根目录只保留工作区脚本、Playwright 与共享配置，前后端各自声明依赖。`@cardvault/shared` 以 TS 源码直引，由 vp build 解析、由 vp pack 内联，避免额外的构建步骤。服务端开发时仍直接运行 `src/index.ts`（Node 24+ 原生剥离类型），生产用 vp pack 产出 `apps/server/dist/index.js`；`PACKAGE_ROOT` 由模块位置推导，源码与 bundle 共用同一套 `.env`、数据目录与迁移路径。技术栈保持 D2/D11 的取舍不变。

## D16. 未发版前的迁移合并

项目尚未发布，保留三段增量迁移只会让首次部署多执行两次 `ALTER`。把迁移重置为单一初始迁移（包含 `holo`、`qrsig`、`ptqrtoken`、`qq_uin` 全部列），本地开发库按新迁移重建，旧库已备份为 `data/vault.db.bak-20261018`。迁移目录随服务端移动到 `apps/server/drizzle/sqlite`，继续由 `pnpm db:generate` 维护。

## D17. 移除 Origin 同源校验

最初在 `http.ts` 里用 `PUBLIC_URL` 白名单校验写请求的 Origin。部署到局域网 IP 后，浏览器 POST 携带的 Origin 与默认的 `http://localhost:52188` 不一致，取码接口被判 `cross_origin`，页面能打开但二维码请求 403。单用户私人应用的 CSRF 实际由 `SameSite=Lax` 的 HttpOnly 会话 Cookie 承担（跨站 POST 不携带 Cookie），JSON 写接口也无法被简单表单跨站提交，因此该校验是冗余的，还强制 `PUBLIC_URL` 与实际访问地址严格一致。移除 `assertSameOrigin` 后，「后端代理腾讯二维码」不再依赖站点地址配置；`PUBLIC_URL` 仍用于 QQ 回调与 Secure Cookie 判定。

## D18. 自定义裁切模式只保存归一化四角

用户有大量同一拍摄位置、同一裁切策略的照片，每次重复拖四角不现实。模式保存四个角的归一化坐标（`0..1`）而不是示例照片或像素坐标：像素坐标绑定图片尺寸，换一张分辨率不同的照片就失效；保存照片则让模式变成第二个图片库，备份体积和权限面都扩大。归一化坐标可以直接跨宽高比复用，正好对应用户所说的「四个落点在图里的相对位置」。模式存在 `crop_presets` 表并随用户级联删除，前端在「整图」右侧列成快捷按钮，点击即替换四角；手动拖动或重新识别会取消当前模式的高亮，避免误以为仍在套用。

## D19. 构建、检查与格式化统一交给 vp（Vite+）

原先 `vite`、`tsup`、`tsc` 三套工具各自维护配置，脚本还要手工组合。改用 vp 1.3 后：前端 `vp dev` / `vp build`，服务端 `vp pack`（tsdown）产出 ESM 的 `apps/server/dist/index.js`，`vp check` 一次完成格式化、lint 与类型检查，根目录 `vite.config.ts` 承载 workspace 级 fmt/lint 规则。`@cardvault/shared` 用正则匹配 `deps.alwaysBundle`，确保 `@cardvault/shared/constants` 这类子路径也被内联，生产 bundle 自包含；`outExtensions` 固定为 `.js`，与 `start` 脚本一致。开发时服务端仍用 `node --watch src/index.ts`（Node 原生剥离类型），不额外引入 tsx；`package.json` 不声明 `packageManager`，由 vp 依据 lockfile 代理 pnpm。drizzle 生成的迁移快照通过 `apps/server/.prettierignore` 排除，避免 `vp check --fix` 改写生成物。

## D20. 后端迁移到 Hono（取代 D2）

node-app-starter 的 monorepo 默认后端是 Hono，用户也明确要求按指南采用。迁移只替换 HTTP 层：路由、路径参数、查询参数、错误处理与静态资源由 Hono 组织，`@hono/node-server` 的 `serve` 负责监听；`HttpError` 通过 `app.onError` 统一映射为原样的 JSON 错误体。认证、限流、卡面解码、SQLite 与迁移逻辑不动，业务接口、Cookie、状态码与 E2E 契约全部保持，14 项 E2E 在迁移后仍通过。`node:http` 只保留 `clientError` 兜底与 `Server` 类型。这样既满足指南的框架默认值，也不改变 D3/D4/D5 等存储与交互决策。

## D21. Liquid Glass 控件层与 Tailwind CSS v4

页面交互控件统一改用 Liquid Glass（React 19 + Tailwind CSS v4），组件从上游 `bilalgursen/liquid-glass` 原样复制到 `apps/web/src/components/liquid-glass/`，不重写引擎或着色器，也不改动组件源码；通过 `@ui-sdk/core`、`@ui-sdk/react` 提供按钮、菜单、对话框与输入框行为。定制只走文档暴露的 `className`、`bg-*`、`text-*`、`tint`、`material` 等 props。为避免上游文件被改写，根目录 `vite.config.ts` 的 fmt 与 lint 均排除 `**/components/liquid-glass/**`。

分工保持「玻璃给控件，不进面板」：登录二维码卡、空匣提示等少数内容卡用 `GlassCard`；上传与裁切模式面板保持普通 `.panel`；弹窗用 `GlassDialog`，菜单用 `GlassDropdownMenu`；输入框、分段步骤条、镀层开关分别用 `GlassInput`、`GlassTabs`、`Switch`。平铺在浅色面板上的控件用 `material="tinted"` 加 `bg-*`，避免透明玻璃在单色底上变成灰色药丸；同一行控件各取同一 `size`，独立玻璃按钮间距不小于 8px。主操作统一用暖玫瑰色（`bg-rose-deep`、`.dialog-primary`），其余操作为玻璃次级按钮；菜单、关闭、删除等纯图标动作配 `aria-label`。

D11 的暖粉配色与收藏氛围保留，但底色改为更清晰的暖橙/玫瑰/奶油径向渐变，让透明玻璃有颜色可折射；排版按设计规范收敛为 PingFang（界面与标题）与 JetBrains Mono（进度、日期等数据），不再用宋体做展示标题；元信息字号不低于 12px，减少说明性小字，层级交给字号、字重与留白。

## D22. 卡片列表按卡片日期倒序

卡片是收藏者按「发行/收录的日子」整理藏品，创建时间只是入库先后，不代表卡片本身的先后。`GET /api/cards` 改为按 `card_date` 倒序，日期相同再按 `created_at`、`id` 倒序保证顺序稳定；前端在新建与编辑后也按同一规则重排本地列表，避免刷新前后顺序跳变。

## D23. 卡片线性浏览与端详切换

手牌环从「循环队列」改为线性浏览（取代 D6 的循环部分）：`position = -angle / step` 表示居中卡片序号并夹在 `[0, count - 1]`，首张之前和末张之后不再出现对端卡片；拖动、惯性与吸附都以该范围为边界，到达两端即停止。可视槽位取奇数（窄屏最多 5、桌面最多 7），让居中卡片两侧对称，窗口外卡片自然隐藏；进度数字也按线性序号显示。

端详界面在屏幕左右两侧加入上一张/下一张玻璃按钮，复用当前卡片列表顺序（日期倒序）。到达列表两端时对应按钮禁用；切换卡片时通过 `key` 重挂卡片与标题以重播入场动画，并重置翻面、彩光、菜单与编辑状态。移动端端详卡片宽度相应收窄，为两侧按钮留出空间。

## D24. 卡包、底部 Liquid Glass tabbar 与设置页

卡片数量增长后，单一平铺的收藏需要按系列/主题分组。引入 `packs` 表与 `cards.pack_id` 外键（可空以兼容旧数据）：服务端在首次访问时创建「默认卡包」并把无归属旧卡片迁入，`GET /api/cards` 支持按卡包过滤，`POST /api/cards` 指定收入卡包。删除卡包需二次确认并级联删除包内卡片，且至少保留一个卡包；默认卡包不预置到迁移 SQL，而是在运行期幂等补齐，避免手改生成的迁移并兼容任意已有用户。

导航从右上角菜单改为底部悬浮 Liquid Glass tabbar：左侧 `GlassButton` 图标切换卡包，中间 `GlassTabs` 切换「卡片 / 设置」，右侧玫瑰色 `GlassButton` 收录新卡。三个控件同为 48px 高、间距 8px，沿用「玻璃只给控件、面板保持普通底色」的分工；原有右下角新增按钮被 tabbar 右侧按钮取代。卡包列表与重命名/删除确认仍用普通面板 + 玻璃控件，当前卡包 id 写入 `localStorage` 以便刷新后留在上次的卡包。

原先右上角的头像与「收藏匣」菜单（自定义裁切模式、退出登录）整体迁移到新增的设置页，卡片页顶栏只保留品牌与当前卡包名标签（后续界面收敛见 D26）。设置页独立滚动，与卡片页共用底部 tabbar（端详时隐藏）；相关 E2E 入口同步改为「设置」页。

## D25. 全面接入 @homurajs/auth 与可配置的多登录方式

> 账密登录与初始账密配置已被 D29 移除；用户名改为展示名，登录方式保留 QQ 与通行密钥。

认证层改为 `@homurajs/auth`：使用其 `sqliteAuthTables` 作为 `users` / `passwords` / `oidc_identity_links` / `webauthn_credentials` / `refresh_tokens` / `identity_directory` 的 schema，`SessionManager`（短期 HS256 access JWT + 轮换 opaque refresh）替代原自管 `sessions` 表，`PasswordProvider`（scrypt）与 `WebAuthProvider`（WebAuthn，`@simplewebauthn/server` + 前端 `@simplewebauthn/browser`）提供账密与通行密钥，Hono 路由分别从 `@homurajs/auth/hono` 与 `@homurajs/auth/webauthn` 挂到 `/api` 下。QQ 扫码与 QQ OAuth 不是 OIDC，保留腾讯协议适配，但身份解析、用户锚点与会话全部改走 `createDefaultIdentityResolver` + `SessionManager`：旧 `users.qq_open_id` 在迁移中写入 `oidc_identity_links`（provider `qq`，`qq:<uin>` / openid / `dev:local` 分别沿用原格式），保留原用户 id，保证已有卡片与卡包不丢；旧会话表删除，升级后需重新登录一次。

三种方式通过 `AUTH_QQ_ENABLED`、`AUTH_PASSWORD_ENABLED`、`AUTH_PASSKEY_ENABLED` 独立开关（默认全开，至少留一种或 `DEV_AUTH`）；`AUTH_ALLOW_REGISTER` 控制登录页自助注册，`AUTH_BOOTSTRAP_USERNAME/PASSWORD` 用于启动时幂等配置账密账号；已登录账号也可在设置页绑定用户名/密码（`PUT /api/account/username|password`），把账密落到同一个本地用户。通行密钥开启时 `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGINS` 可覆盖缺省值（由 `PUBLIC_URL` 推导，非 production 附带本地 Vite 开发端口），challenge 存在进程内 TTL-KV。会话密钥优先 `AUTH_SESSION_SECRET`，未配置时在 `DATA_DIR/.auth-secret` 生成并持久化，避免每次重启把所有人踢下线；`SESSION_DAYS=0` 映射为 400 天滚动 refresh（`AUTH_ACCESS_TTL_SEC` 默认 2 小时），保留永久在线的产品语义。密码修改走自定义接口：调用 `PasswordProvider` 后 `revokeUser` 吊销其他设备的 refresh 并为当前请求换发新会话。迁移中的 `users` 重建在 `PRAGMA foreign_keys=OFF` 下执行（`db.ts` 在跑完迁移后再开外键），防止 SQLite DROP TABLE 级联误删卡片/卡包。

## D26. 卡片页去顶栏与设置页文案收敛

> 设置页退出登录与用户名等交互位置已由 D29、D31 调整。

卡片页完全移除顶部栏（品牌与当前卡包标签都不再显示），当前卡包名称改以纯文字 chip（无图标）形式出现在底部进度「当前/总数」左侧，方便在小屏上把全部顶部空间让给手牌环。设置页同时移除「CardVault」品牌标题和「收藏匣」分组字样，只保留「设置」标题、账号资料、登录与安全（退出登录位于该面板末尾）、裁切模式入口，所有操作含义由行标题与图标承担，避免重复品牌与多余分组注释。

## D27. 卡片编辑支持移动卡包

卡片归属可能随整理变化，因此在端详编辑弹窗增加 `GlassSelect` 选择卡包，复用 `PATCH /api/cards/:id` 的可选 `packId`：服务端校验目标卡包属于当前用户，前端更新本地列表后卡片按新 `packId` 归入目标卡包；若移出当前卡包，端详随当前列表重算自然关闭，并 toast 提示目标卡包名称。这样无需删除重建卡片即可整理卡包，也不改变卡片 id、图片与创建时间。

## D28. 最新卡片视觉上置顶

卡片列表按 `card_date` 倒序（同日按 `created_at`、`id` 倒序），index 越小越“晚”。手牌环的 z-index 直接随列表序号递减（`100 + count - index`）：越靠前的卡片层级越高，压在后面的卡片之上；不再按槽位从左到右递增，因此无论当前扇面滚到哪一段，最新卡片在被看到时总是在最上层。

## D29. 移除账密登录，用户名改为展示名与多通行密钥

私藏场景只需要 QQ 扫码与通行密钥两种入口，账密带来额外密码管理负担，因此移除登录页账密面板、`PasswordProvider`/密码路由与 `PUT /api/account/password`、`AUTH_PASSWORD_ENABLED`、`AUTH_ALLOW_REGISTER`、`AUTH_BOOTSTRAP_*` 配置；`passwords` 表随 `sqliteAuthTables` 保留但不再读写。用户名能力保留：仍可通过 `PUT /api/account/username` 设置唯一用户名，它不再用于登录，而是作为“真正的用户名”显示在设置页账号卡头像右侧（未设置时回退昵称），同时作为 WebAuthn 的 userName。同一本地账号的 `webauthn_credentials` 为 1:N，可在设置页绑定、重命名和删除多枚通行密钥；删除最后一枚前仅要求还保留了外部身份（QQ/开发登录）。退出登录按钮移入账号卡内部右侧，确认弹窗仍用 `GlassDialog`。

## D30. 弹窗只通过按钮退出、取消实色与玻璃叠层隔离

所有 `GlassDialog` 一律设置 `dismissible={false}`，自定义 `.sheet-backdrop` 面板移除点击外部关闭和 Esc 监听：弹窗只能通过界面上的取消/关闭/确认按钮退出，避免误触丢失输入。所有「取消」按钮改为实色 `.dialog-cancel-btn`（暖纸色实底与描边），不再使用 `GlassButton`/透明玻璃。Liquid Glass 引擎会按屏幕几何把可见玻璃按钮当成邻居互相投射光线与折射，弹窗叠在带玻璃控件的面板上时，下层按钮会干扰上层弹窗玻璃；因此在嵌套弹窗打开时暂不渲染下层面板（卡包 sheet、裁切模式 sheet、设置页通行密钥 list card），并把其余下层容器标记 `data-glass-skip` 退出玻璃采样，保证上层弹窗控件干净、不被下层玻璃干扰。

## D32. 卡片坠落过渡、日期区间筛选与主题切换

选中卡片不再立即切到端详：`RingStage` 先进入 `is-dismissing` 状态，选中槽位保持原位并置顶，其余槽位通过 CSS 独立的 `translate/rotate` 属性错峰向下坠落（不覆盖原有 `transform` 弧线排布），等待动画时长与最长延迟结束后才触发 `onExamine`，再以源卡当时的矩形做共享元素过渡；`.vault.is-examining .ring-stage` 只做极短淡出，避免整扇牌再次移动。坠落后的 dismissing 状态会一直保持到端详打开、并在端详关闭后才复位，避免移除动画时其他卡片瞬移回原位而闪出鬼影。

快速浏览页右上角增加筛选按钮，点击打开 `GlassDialog` 日期区间筛选（起止日期，可单边留空，可清除）；筛选状态保存在 App 中并作用于当前卡包列表、进度与端详前后切换。筛选按钮在有筛选时为玫瑰主题色玻璃，无筛选时为白色玻璃；筛选后无结果时空状态提示可清除筛选。

设置「功能」增加主题设置：跟随系统 / 浅色 / 深色，模式持久化到 `localStorage`，由 `lib/theme.ts` 写入 `html[data-theme]` 与 `color-scheme`（系统模式监听 `prefers-color-scheme`）。Tailwind 的 `dark` variant 改为绑定 `[data-theme='dark']`，使 Liquid Glass 自带 `dark:` 样式跟随主题；Liquid Glass 引擎依据 `color-scheme` 自动选择深色玻璃，同时新增 `styles/theme.css` 覆盖暗色下各面板、卡片页、端详、弹窗、表单与登录页的硬编码浅色。

## D31. 账号卡只显示用户名，图标按钮与通行密钥列表层级

设置页账号卡做减法：头像右侧只保留用户名一行（回退昵称，不再显示第二行昵称/账号说明）；原「登录与安全」里的用户名修改收编进账号卡，与退出登录一起改为头像右侧的图标按钮（`aria-label` 与 `title` 保留完整含义）。退出登录确认改为 Regular `GlassDialog`（非 alert）+ 实色取消按钮 + `GlassButton` 玫瑰色主按钮，使整个退出流程保持 Liquid Glass 观感。通行密钥从「登录与安全」中的 item 行提升为独立分组标题，右侧放添加按钮，下方 list card 逐行展示多枚通行密钥；自定义裁切模式获得「功能」分组标题。按用户要求，本项目不再编写、维护或运行 E2E 测试，提交前只跑 `pnpm check`。

## D33. 亚克力卡面、闪卡镭射与手牌环标题

卡片从有色渐变边框改为中性清透的亚克力板（Liquid Glass 质感）：透明板体、明暗折光边线、轻微冷暖色散、表面斜向高光与柔和投影；印刷面内嵌在板内并叠加内缘阴影。卡宽比例统一圆角与边宽（`--card-radius-ratio`、`--card-edge-ratio`），使手牌环过渡到端详时圆角一致，不再出现两种圆角。镭射镀层从覆盖全幅的彩虹条纹改为局部斜向闪卡光带：虹彩光带、微蚀刻交叉纹与窄高光带随 `--hx/--hy` 移动，并用同一斜向遮罩裁切，只在光带内显色，卡面其余部分保持清晰，提升高级感且不干扰观看；亚克力表面光泽压在箔面之上。手牌环卡片名称以小字（`opacity: 0.5`）水平居中显示在卡片上边缘外侧（距卡片约 `2rem`）。

## D34. 自定义头像以独立表存储

头像上传独立建 `user_avatars` 表（用户 1:1 主键、`mime`、`data` BLOB、`updated_at`），而不是把 base64 塞进 `users.avatar_url` 或 `passwords` 等 auth 表：`users.avatar_url` 仍保留第三方登录同步的外部头像语义，`publicUser` 查询到自定义头像时优先返回带版本号的 `/media/avatar?v=<updated_at>` 防止浏览器缓存旧图，QQ 登录同步外部头像也不会覆盖用户上传的图片。前端点击头像选择图片，取中心正方形缩至 256px JPEG 后调用 `PUT /api/account/avatar`，服务端复用卡片图片的 `decodeImage` 格式与大小校验；`GET/HEAD /media/avatar` 挂在登录中间件后，只返回当前登录用户自己的头像并支持 ETag/私有长缓存。
