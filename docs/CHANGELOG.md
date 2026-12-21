# 听潮 TideMusic · 开发档案（至 v2.5.0）

> 这是项目的完整开发档案与逐版本变更（旧 README，保留原样）。  
> 面向使用者的项目介绍、截图和安装包入口见根目录 [README](../README.md)。

## v2.5.0：免费源版（本次只重打包 Windows）

- 新建独立 MIT 库 [tidemusic-sdk](https://github.com/summersix2007/tidemusic-sdk)：零依赖 Node ESM，`search / getStreamUrl / getLyrics`，Audius / Openverse / Jamendo + 自托管 TideMusic（网易云/QQ）适配器；本次以 GitHub 固定 commit 写进 `package.json` / `package-lock.json`。
- 新增 server 免费源配置（`GET/POST /api/free/config`、`POST /api/free/test`）：`audius` 默认开、`openverse` 默认关（当前网络直连超时）、`jamendoClientId` 填了才启用；配置本机 JSON，首次可直接用，不写死在仓库。
- `/api/search` 的 `all` 现在按配置并行加入免费源；`/api/song-url` 对 Audius/Openverse/Jamendo 用搜索结果的 `streamUrl`（作为 `u` 传入；Audius 无 u 时可由 SDK 现算），走现有 `/api/audio-proxy` Range 播放与下载；`/api/lyric` 返回空歌词、`/api/comments` 返回空列表，评论按钮/歌手卡对开放源隐藏（点歌手名只提示）。`openArtist` 守卫避免进入空歌手页。
- UI：SearchView 多源文案、每个有结果的 free source 单独筛选按钮（Audius/Openverse/Jamendo）、免费源 summary 与来源 badge；新增「播放工具 → 免费源」配置面板（两个开关 + Jamendo client_id，保存/重读/测试）；移动端也同步源标签和降级。
- 验证：`npm run build`；server `--check`；真实 API：`all` 搜 lofi 共 15（netease+qq+audius 各 5）→ Audius stream URL → `/api/song-url` 的带 u/不带 u 两条路径 → `/api/audio-proxy` Range 返回 206、audio/mpeg、1024 bytes；歌词/评论/歌手守卫正常。
- UI 自动化：搜 lofi 返回 `全部 80 / 网易云 30 / QQ 20 / Audius 30`，Audius 筛选 30 行、badge 全为 Audius；点播后代理 206，播放按钮变暂停，无 error toast、无 pageerror；5 个 lab tabs、免费源面板默认值正确、无横向溢出、保存成功。
- 边界：临时开 Openverse 10.5s 失败进 warning，Audius 仍返回 3 首样例；Jamendo 无效 id 报 `Invalid Client Id` warning；显式 `source=audius` 正常；恢复原配置。以上是实际结果。
- 发布：生成的 Windows ZIP 在解压后的 fresh data 目录里再跑 API+UI smoke（health 2.5.0，确认子进程用 `runtime\node.exe` 和 stage 自己的 `server/standalone.cjs`）通过；**Android APK 没有重打，仍是 v2.4.01**。
- 免费源不是 VIP 破解：网易云/QQ 仍按账号权益；Audius 的 license 逐首不同（可能是 All rights reserved）；Openverse 是 CC 聚合；Jamendo 是 CC 授权但需要免费 client_id。使用前确认每个源的许可。

## v2.4.01：播放工具（参数 EQ / 本地音乐 / 自接 API / 外观增强）

- **播放工具入口**：桌面 Sidebar 新增「播放工具」，手机 `设置 → 播放工具`；四个页签 `均衡器 | 本地音乐 | 自接 API | 外观`，不把新功能堆进主设置，也不新增手机底栏 tab。
- **参数均衡器**：10 段参数 EQ——每段可调类型（峰值/低架/高架/低通/高通/陷波）、频率 20 Hz–20 kHz、增益 ±15 dB、Q 0.2–18、单独启用；预增益 ±12 dB；7 个预设；实时频率响应曲线用 `OfflineAudioContext` 的 Biquad `getFrequencyResponse` 计算，和实际 DSP 系数一致。接在现有 WebAudio 图上，**只改滤波器系数，不重启歌曲，也不新建 AudioContext**（自动化验证 10 个真实 Biquad 增益与预设一致：`[-1,1,3,4,2,0,-1,-1,1,2]`；关闭时全部归零）。
- **音频输出设备**：支持 `setSinkId` 时列出设备并可切换，Chrome/Edge 有 `selectAudioOutput` 时提供系统选择器；不支持则提示由系统/系统蓝牙管理。偏好本地保存。
- **本地音乐（导入 + 下载合并）**：多选/拖拽音频；读取 ID3v2 标题/歌手/专辑/封面，读不到按文件名；音频二进制在 IndexedDB，不在内存里常驻。**下载不再触发浏览器下载页/浏览器下载条**：桌面 fetch 音频代理 → `/api/local-files/save` 写入可写音乐目录（优先 `~/Music/TideMusic`，回退 `项目/downloads`）→ 元数据写入本地库并 **自动切到「本地音乐」**；Windows 可「打开音乐文件夹」（WPF `shell.reveal` → explorer /select），每条下载曲有文件夹按钮；Range 流播放 `/api/local-files/stream`。手机下载进应用本地库并自动切页。播放队列每首歌的 ↓ 也走这一条。
- **自接音乐 API**：`GET/POST /api/custom-api/config`、`POST /api/custom-api/test`；可填 Base URL、搜索/取链接/歌词路径模板（`{q} {limit} {page} {offset} {id} {level}`）、可选请求头（只存本机、GET 不回显值）。适配 `items/results/songs/list/data/result` 数组、`url`、`lrc/tlyric` 等常见返回；启用后参与全部搜索并出现「自接 API」筛选、播放、歌词、下载；支持测试连接。配置在 WPF sidecar 不可写 AppData 时回退项目根 `.tidemusic-custom-api.json`。
- **歌词字体 / 流动光效**：4 种系统字体栈（无衬线/宋体/楷体/圆体，缺失回退）；流动光效是 2 个径向光团只用 transform 移动的合成层（无 blur、无逐帧 JS），默认轻量开启，可在「外观」关闭，`prefers-reduced-motion` 自动停。
- **排版修复**：PlayerBar 第三列从此前固定 `.8fr` 改为内容宽度（修挤/重叠），窄窗将桌面歌词/睡眠文字收纳成图标并收起音量滑条；歌词头为关闭 × 预留 46px，不再压到「双语歌词」/滚动条。手机 flow 层裁边避免撑宽（innerWidth 保持 390）。
- **轻量**：EQ 为 10 个 BiquadNode + 1 个 preamp，只在首次需要时建一次；曲线仅在打开 EQ 页时本地算；下载流式 fetch 带节流进度；构建前确认清 `dist` 旧哈希 chunk（避免 APK/ZIP 被旧资源撑大）。
- 版本 2.4.01 / versionCode 13。

## v2.3.01：自由探索（重构心动歌单）

- **主导航**：「心动歌单」→「自由探索」（桌面 Sidebar + 手机底部新增探索 tab）。旧心动歌单与原 AI 生成保留在折叠的「小潮 · 旧心动歌单」入口；Settings 的 AI 卡折叠为「AI 辅助 · 标签识别（旧心动歌单）」，存在感降低。
- **无限海面（Folia Lattice 式）**：不再有固定舞台或“替换中心”。整个探索是二维世界坐标平面：**每一颗被发现的歌曲浮标都永久留在海上**（`nodes: {id,track,x,y,parentId,batchId,order}`），父浮标→候选用虚线连线。背后海面/波纹随 5 套主题色；节点是圆形封面唱片，当前播放节点带均衡器。
- **相机/自由漫游**：拖空白海面平移（pointer capture，直接写 `.explore-world` 的 translate3d，**不逐帧 setState**；松手有速度封顶 18px/帧的惯性，最多滑两百多 px）；滚轮/缩放按钮围绕指针/中心缩放；`看全图`自动拥抱所有节点；空白点击收起属性环。所有浮标都可左键/点击重新成为 active 并展开它的指标。
- **探索流程**：active 浮标周围显示 6 颗暗色玻璃指标浮标（icon + 同曲风 / 同语言 / 同歌手·乐队 / 同年代 / 同地区 / 同情绪）。点指标 → 同源候选池（排除全图已有 ID）→ 在 active 周围找空位放置 6 颗新歌曲浮标（占位碰撞检查，多轮换一批继续铺）→ 这一批候选即播放队列；点任意浮标播放它所属的那一批队列，active 变成它、展开它的指标。支持 `换一批`、`收起`、`上一步`、`起点`、航迹点跳回、`跟随正在播放`、无当前歌曲时搜索种子/收藏挑种子。
- **键盘（Folia 式）**：方向键按空间方向选最近浮标并自动平移相机，`Enter` 无属性时展开、有属性时播放 active 的批次，`Esc` 收起，`Shift+方向键` 平移镜头；App 的全局方向键 seek/volume 在 explore view 让位（Space/L 等保留）。
- **轻量**：整个相机只动 world transform；惯性用 rAF + 速度衰减；节点不循环动画（只有当前播放的均衡器一根小动画）；无 backdrop-filter 浮标（静态深色玻璃渐变）；桌面背景模糊只在静止层，手机隐藏模糊/glow，只剩一层轻波纹；ExploreView 只在探索 tab 挂载，离开即卸载；候选/标签只在点击指标时请求、缓存服务端 `data/explore-tags.json`。
- **播放队列**：新增共享 `QueueDrawer`（桌面右抽屉 / 手机底部 sheet），PlayerBar/手机播放条有队列按钮；`usePlayer.removeFromQueue` 可删任意一项，删当前歌会接着播下一首，删除不影响收藏与歌单。加载 effect 改为依赖 `currentTrack?.id`，删前后歌不会重载当前播放。
- **标签数据**：同歌手/乐队、年代（十年桶）用接口元数据；QQ/网易云本身不提供可靠的曲风/语言/地区/情绪 → `POST /api/explore/tags` 用现有 OpenAI 兼容 AI 配置打标签，`/api/explore/branch` 用同一源 candidate pool（网易云 simi_song + cloudsearch；QQ search）并按标签筛选，结果缓存 `data/explore-tags.json`。ACG 统一叫 ACG（不写二次元）。AI 未配置/失败时隐藏无法判断的指标，歌手与年代仍可用。
- **提示词**：云端单曲完整版、候选批量版、本地小模型精简版都在 `docs/free-explore-prompts.md`；模型只做标签，不生成歌单。
- 版本 2.3.01 / versionCode 12。

## v2.2.0：发评论修复、刷评模式、评论红点、渐变与透明度

- **发评论修复**：SDK `comment_add` 默认 xeapi v3 会返回 code 250「风险提示」；server 改为 `comment_add({...crypto:'eapi'})`（旧 eapi v2 加密），实测 750ms code200 并返回 commentId。发送成功后若评论索引延迟导致首刷为空，最多自动重试 4 次（900ms 间隔）直到出现；手机与桌面 CommentsModal 都有。
- **能看完所有评论**：默认改「最新」，server 用 `comment_music` offset 分页（实测 14 页 272 条全量）。进入评论后自动预加载（480ms/页，不用划到底）、「已加载 x / total」进度、末尾「已看完全部 x 条」。`offsetRef` 用**原始已请求条数**而不是去重后的 comments.length 当 offset，修复去重后重复请求同页的问题。
- **最热**：`comment_new sortType=2` 热度分页（约 215/271，热度接口会重复）；独立 offsetRef 去重后继续；热度榜提前结束时显示「已显示 x / total · 看最新全部 →」。
- **手机刷评**：默认「刷评」模式，每条评论整屏卡片（`scroll-snap-type: y mandatory` + `scroll-snap-stop: always`），上下滑像刷视频；封面歌名 track card、NO. xx/总数、上滑提示、骨架屏、列表/刷评切换。
- **评论红点**：歌词页评论图标显示总评论数；`tide.comments.seen.v1` 记录看过总数，`total > seen` → 红底 `is-new`，打开加载后变灰 `is-read`。换歌自动拉 total（limit1，QQ 未登录不请求）。
- **渐变度 / 透明度**：appearance 新增 `gradient`、`transparency` 0–100，默认 **0 / 0 = 原来的界面**。渐变度 → soft-light 渐变叠层（0–0.55 opacity）；手机透明度 → `data-glass` 透明卡片 + backdrop blur + saturate 玻璃质感；电脑透明度 → `window.opacity` WebMessage → WPF `Window.Opacity = 1 − t×0.8`（真透出桌面，最低 0.2），C# 回执 `window.opacity.state`。两边 Settings 都有两条滑条 +「恢复原界面（0 / 0）」。
- 手机/电脑版本 2.2.0；Android versionCode 11。

## v2.1.0：桌面端补齐手机更新

- **桌面评论**：PlayerBar 新增评论按钮 → `CommentsModal`（最热/最新、总数、加载更多、地区/点赞/回复摘要；网易云已登录可发 1400 字；QQ 登录后只读，未登录门禁）。复用 `/api/comments` 与 `POST /api/comments`。
- **桌面歌手**：搜索从歌曲 artists 聚合 top 8 歌手卡（按当前来源筛选）；点击 `openArtist`；`/api/artist-info` 拉官方头像、别名、简介/歌曲专辑数；ArtistView 展示可展开简介，无信息回退歌曲封面。
- **桌面搜索历史**：`tide.search.history.v1` 12 条 chips，可重搜/清空。
- **桌面睡眠定时**：PlayerBar 4 个按钮→0–60 分钟滑条；激活后可调、显示剩余、更新/取消。
- **桌面存储缓存**：Settings「存储与缓存」卡（localStorage、WebView2 缓存、Node 编译缓存、临时目录）；MainWindow 新增 WebMessage `storage.info` / `storage.clearWebView`（DevTools `Network.clearBrowserCache`，不碰 cookies/登录），实测 WebView 缓存 67.7→37.0MB；清 Node 编译缓存走 server。
- **桌面外观补全**：头像上传/恢复默认、开机画面开关、0.8–4 秒滑条、开场文字、背景图上传/恢复主题渐变、预览；Topbar 显示头像；与手机共用 SplashScreen 设计。
- **桌面本机数据清理范围对齐手机**：清 stats/today（和 library/heart 一起）。
- 手机专属的流量/电量、Android 媒体通知等硬件项不适用于桌面端。
- 版本 2.1.0 / versionCode 10。

## v2.0.0：外观个性化 + 操作体验优化

- **开机画面**：`SplashScreen.jsx` 全屏启动图（参考网易云启动页排版：全屏封面/渐变 + 文案 + 左下品牌 + 右下跳过 + 进度线）；背景默认跟随主题渐变，可上传图片（canvas 压缩 dataURL）；可开关、0.8–4.0s 时长滑条、自定义开场文字、预览；每次启动一次（sessionStorage `tide.splashSeen.v2`），可跳过；带缩放/上浮/进度动画。
- **头像**：`tide.appearance.v2.avatar` 上传头像（360px 压缩 dataURL）或恢复默认；首页右上账号按钮显示头像；无自定义时 fallback 到网易云/QQ 账号头像；开机画面品牌区也用头像。
- **颜色风格**：5 套主题（海风蓝/樱花粉/薄荷青/晚霞橙/星夜紫）`html[data-theme]` 控制全站背景/歌词/评论/登录 sheet/导航/播放条/主按钮/进度条等；设置里色板切换即时生效；mobile.html 内联脚本在 React 前应用 theme 避免闪烁；meta theme-color 同步。
- **操作优化**：搜索历史（`tide.search.history.v1`，最多12条，chips 点击重搜/清空）；设置中新增「外观与个性化」区（主题/头像/开机画面）。
- 保留上版：网易云评论（读+发）、QQ 评论登录后只读、歌手搜索结果 & 歌手详情、存储缓存管理、流量/电量、主题/返回/媒体等。
- 桌面端同步：App.jsx 共享 `tide.appearance.v2`，应用 data-theme、渲染 SplashScreen、SettingsView「颜色风格与启动画面」卡（5 主题/预览），Topbar 头像；styles.css 加 4 套主题变量 + 同款 splash 样式。
- 版本 2.0.0 / versionCode 9。

## v1.6.0：网易云评论、歌手详情、存储缓存管理

- **评论**：`GET /api/comments`（Netease：comment_hot / comment_new(sortType 3) + comment_music(total)；QQ：必须 `auth.qq.token`，否则 401，只读）；`POST /api/comments`（Netease 登录后 comment_add(type 0)，最多 1400 字，成功刷新最新）。手机歌词工具行「评论」→ MobileComments 全屏 sheet：最热/最新、总数、头像/时间/回复摘要/点赞数、加载更多、发送评论（需网易云登录）、QQ 仅登录后查看、空态/重试。
- **歌手**：手机搜索从歌曲 artists 聚合 top 6 歌手卡（collectArtists）；点开 `MobileArtist` 详情（头像、别名、简介、歌曲/专辑数、播放全部、加载更多）。server `/api/artist-info`（Netease artist_detail：封面/简介/别名/数量；QQ fallback 用歌曲封面）；openArtist 并行拉 artist + artist-info。
- **存储与缓存**：server `/api/storage-info` `/api/storage/clear`（Node 编译缓存/临时目录，清缓存保留 auth.json）；TideUsagePlugin 新增 getCacheInfo/clearWebViewCache（WebView.clearCache(true)，不清 localStorage）；MobileSettings「存储与缓存」卡显示本机数据/WebView缓存/Node编译缓存/临时文件 + 清 WebView、清 Node 编译缓存按钮。`lyricStore` 内存 LRU 最多 60 首；stats normalizeStats 按最近 366 天裁剪 days（totalSeconds 保留）。
- 版本 1.6.0 / versionCode 8。

## v1.5.0：媒体通知重点修复 + 流量/电量监测

- 官方指南：媒体会话通知豁免 POST_NOTIFICATIONS；关键问题在**服务启动时机**。`capacitor.config.json` 加 `plugins.MediaSession.foregroundService: 'always'`。
- `useMediaSession` 重写启动顺序：track effect 内**先 `setPlaybackState('playing'|'paused')`** 立即请求启动前台服务，再 `setMetadata`（先不传封面）。封面由 JS 通过本地 `/api/audio-proxy` 拉取转 **dataURL** 后再次 `setMetadata`，避免插件原生 `HttpURLConnection` 无超时下载图片阻塞唯一的插件线程。首帧 metadata/position 状态继续同步。
- 调研结论：ColorOS「媒体流体云」是**按包名的系统白名单**（社区需 Xposed 改白名单），普通第三方包名/权限不能保证上岛；Android 通知栏/锁屏的 MediaSession 卡片是标准通道。若依然不显示，请区分「通知栏媒体卡」和「状态栏流体云」。媒体卡若被通知权限影响，需允许通知；插件自带 FOREGROUND_SERVICE_MEDIA_PLAYBACK/MediaSessionService，另有 MainActivity 主动申请 POST_NOTIFICATIONS。
- **流量/电量监测**：新增自定义 `TideUsagePlugin.java`（Capacitor 8 本地插件）并在 MainActivity `registerPlugin(TideUsagePlugin.class)`；JS `src/lib/nativeUsage.js` 封装 + MobileSettings「流量与电量」卡。
  - TrafficStats.getUidRxBytes/TxBytes（开机以来 UID 流量，2s 采样差分实时网速）
  - BatteryManager 电量 / PowerManager isCharging / 温度（若有）/ isIgnoringBatteryOptimizations / powerSaveMode / 进程运行时长
  - 按钮：申请忽略电池优化（打开系统 ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS，manifest 加 REQUEST_IGNORE_BATTERY_OPTIMIZATIONS）、查看系统电量使用（ACTION_APPLICATION_DETAILS_SETTINGS）
  - 说明：Android 不向普通 App 开放逐应用耗电明细，面板展示当前电量/充电/温度/电池优化状态并可跳系统耗电排行。
- version 1.5.0 / versionCode 7。

## v1.4.0 修复/提升：返回与流体云 bridge、睡眠滑条、喜欢歌单、丰富播放条

- **根因：Capacitor bridge 不在 http 127.0.0.1 页面**。`isTrustedOrigin()` 对 allowNavigation 的 host 只允许 **https**；之前从本地 origin `https://localhost` 跳到 `http://127.0.0.1:45800/mobile.html` 后 `@capacitor/app`/`@capgo/capacitor-media-session` 都是 no-op。
  - 修复：把构建后的 mobile 页面放到 Capacitor `www` 本地源（`www/mobile.html` + `www/assets`，`www/index.html` 仍是等待本地 Node 的 bootstrap）；bootstrap 改 `location.replace('/mobile.html')`，留在 `https://localhost` → bridge 可用。
  - `api.js` 新增 `apiBase`（`window.__TIDE_API_BASE__`，只在本地 origin 页面由 mobile.html inline script 设为 `http://127.0.0.1:45800`）；所有 `api` fetch 与 usePlayer 的 audio-proxy 用它。`usePlayer` 的 Audio 设 `crossOrigin='anonymous'`，server 增加全局 CORS（`*` + OPTIONS preflight + Range），`/api/health` 原 CORS 保留。注意：origin 变 `https://localhost` 后，旧的 127.0.0.1 origin 本地收藏/统计不继承（登录在 server dataDir，不受影响）。
- **睡眠定时**：4 个按钮改 range 0–60 分钟（0 关闭），拖动即设 `sleepEndsAt`，显示「将在 N 分钟后暂停」与刻度，滑块/弹层动画。
- **喜欢**：歌词「喜欢」写 `library.favorites`，新增「歌单 → 我喜欢的歌曲」列表（播放全部/空态/数量）。底部播放条也加心形 like（同一 toggleFavorite）。
- **底部播放条丰富**：可拖动进度 range、时间、音质/试听徽章、歌手·专辑、播放 EQ 小动画、like 心；CSS 增加 tab 弹跳、卡片按压、歌词/登录 sheet 进入、喜欢 pop 动画，带 `prefers-reduced-motion` 兜底。
- **运行时权限**：MainActivity.onCreate 在 Android 13+（SDK 33+）用 `ActivityCompat.requestPermissions` 主动申请 `POST_NOTIFICATIONS`；manifest 增加 `POST_NOTIFICATIONS` + `WAKE_LOCK`（媒体插件已带 FOREGROUND_SERVICE / FOREGROUND_SERVICE_MEDIA_PLAYBACK 与 MediaSessionService）。拒绝通知不影响播放，但通知栏媒体卡可能不显示，可到系统设置手动开启。
- 版本 1.4.0 / versionCode 6。

## v1.3.0 更新：首页/设置/返回手势/系统媒体控制

- **首页合并**：底部 tabs 改为 **首页 / 搜索 / 歌单 / 数据 / 设置**；`首页` = 原「发现」hero 搜索 + 今日想听/日推/推荐/今日歌单。搜索仍保留独立 tab。
- **设置回来**：新增 `src/mobile/MobileSettings.jsx` — 音乐账号状态 + 管理登录、5 档播放音质（QUALITY_OPTIONS；`tide.mobile.quality` 传入 usePlayer，切换后重载当前歌保留进度）、清空本机听歌数据/收藏（confirm；不动云端）、关于/版本。不含桌面歌词。
- **歌词 X/安全区**：Android 15/16 edge-to-edge 下状态栏压住顶栏 → `.m-app`/`.m-lyrics` 加 `padding-top: max(env(safe-area-inset-top), 28px)`；歌词 X 放大到 44×44。headless 验证：pad 28、X box 44×44、点击后 lyrics 关闭。
- **系统返回/侧滑**：新增 `@capacitor/app@8.1.2` `backButton` 监听（Capacitor 8 兼容）。顺序：关闭 auth → sleep → lyrics → shelf → 回首页（tab=home）→ 最小化 App。Android 返回手势/硬件键由系统事件触发。
- **OPPO 通知栏/锁屏媒体控制**：新增 `@capgo/capacitor-media-session@8.1.12` + `src/hooks/useMediaSession.js`。绑定 play/pause/prev/next/seekto/seek±/stop，设置 metadata（封面/标题/歌手/专辑）、playbackState、每秒 positionState。插件自带 MediaSessionService/MediaButtonReceiver 与 `FOREGROUND_SERVICE`、`FOREGROUND_SERVICE_MEDIA_PLAYBACK` 权限；headless 播放后 navigator.mediaSession.title/artist/state 正确。真机 Fluid Cloud/通知栏展示待用户验证。
- 依赖 install 注意：root 项目也需 `@capacitor/app`、`@capacitor/core`、`@capgo/capacitor-media-session`（Vite 解析 import 用）；mobile-app 用 `@capacitor/app@8.1.2`；安装 @capacitor/app 时避免 npm spec 引号导致的 file: 依赖。

## v1.2.1 修复：Android 独立版 /tmp 权限

- 真机截图报 `EACCES: permission denied, open '/tmp/anonymous_token'`：Android 没有可写的 `/tmp`，嵌入式 Node 的 `os.tmpdir()` 仍指向它，网易云 generateConfig 写匿名 token 失败 → 搜索和扫码登录都失败。
- 修复 `mobile-app/node-main.cjs`（最终 `www/nodejs/main.js`）：在 dataDir 下建 `tmp`，设 `TMPDIR`/`TMP`/`TEMP` 指向它，并覆盖 `os.tmpdir()` 返回该目录。v1.2.1 / versionCode 4（同签名可覆盖 v1.2.0）。之后搜索、扫码登录的 NetEase 匿名配置会写进 App 私有沙盒。

## v1.2.0 更新：真正的独立 Android 手机版

- **内嵌完整后端**：APK = Capacitor 8.7.1 壳 + `@capawesome/capacitor-nodejs@0.3.1`（Node 24.5.0-capawesome.1 Mobile runtime）+ `www/nodejs`（server/ + dist/ + 生产 node_modules，约 127MB）。不再需要电脑、同一 Wi‑Fi 或配对链接；v1.1 的链接连接器已被启动页替换。
- 启动：`www/index.html` 轮询 `http://127.0.0.1:45800/api/health` → 就绪后 `location.replace('/mobile.html')`。Node 入口 `mobile-app/node-main.cjs`（最终 `www/nodejs/main.js`）用 `require('bridge').app.datadir()` 取应用私有数据目录，设置 `TIDE_DATA_DIR`、`TIDE_IDLE_EXIT=0`、`TIDE_MOBILE_EMBEDDED=1`、编译缓存到数据目录，然后 require 现有 `server/standalone.cjs`。
- `server/index.cjs`：embedded 模式下 NetEase 匿名 key/token 改为**进程内** generateConfig（带 90s timeout，不再 execFile；桌面执行路径不变）；`/api/health` 加 `Access-Control-Allow-Origin: *` 供 bootstrap 轮询。本地 Node 24.10 用新数据目录验证：health、未登录 state、在线搜索 3 首、网易云 QR 生成成功，SDK 加载 2.1s。
- **手机内登录**：新增 `src/mobile/MobileAuth.jsx` — 网易云 / QQ 音乐（QQ 音乐 / 手机 QQ / 微信）二维码登录、1.6s 轮询、过期/失败换码、已连接昵称与退出；登录/退出 reload。手机页所有“去电脑登录”文案改成 CTA。实测未登录 CTA、网易云 QR 180×180、QQ 3 通道 + QR、已连接「六叠夏」显示，无 pageerror。
- **APK 细节**：minSdk 24 / compileSdk 36 / targetSdk 36，versionName 1.2.0 / versionCode 3，签名 keystore 与 v1.1 相同（`mobile-app/android/tide-release.jks` + `keystore.properties`，可覆盖升级同签名旧版）。仅 **arm64-v8a**（`defaultConfig.ndk.abiFilters 'arm64-v8a'`），**170.83MB**（3 ABI 原本 405MB）；内含 arm64 的 libnode.so/libcapacitor-nodejs.so/libc++_shared.so。
- 构建记录/坑：Gradle wrapper 8.14.3 自动下载 10s 超时 → curl 续传；Node runtime zip GitHub 直链被 reset → **GitHub API release asset 直链**（asset 714131637，`Accept: application/octet-stream`，25 秒）下载到 `tools/gradle-home/caches/capawesome-capacitor-nodejs/` 并校验 SHA256 `1aba9d…cc3b5`；Android NDK linker 不支持中文路径（clang unable to execute command）→ `subst T:` 把项目根映射为 ASCII，`ANDROID_HOME=T:\tools\android\sdk`、`GRADLE_USER_HOME=T:\tools\gradle-home`、`TMP=T:\tools\tmp`，从 `T:\mobile-app\android` 运行 `gradlew.bat assembleRelease --no-daemon --console=plain` 成功（4m2s）。SDK 需 Android 36、NDK 27.0.12077973（Gradle 默认）、CMake 3.22.1（Gradle 默认），另装了 27.3.13750724 / CMake 3.31.6。
- 说明/限制：本机没有 Android 真机/模拟器，**APK 没有做真实安装运行测试**（已验证签名/包信息/ABI 库/assets 内容 + 嵌入服务器在 Node24 本地实测 + 手机登录/前端 headless 实测）。仅 arm64 设备。桌面与手机的 stats/library 仍各自独立（手机的数据在 App 私有沙盒 WebView localStorage）。后台/锁屏播放依赖 WebView audio，未在真机验证。

一款本地优先的 **网易云音乐 + QQ 音乐** 双源播放器：两边扫码登录、歌单导入、混合同一播放队列，内置本地聆听 Agent「小潮」生成 **心动歌单**。
天蓝透明 + 液体玻璃界面，Windows 上现在是 **WPF 原生宿主 `TideMusic.exe`**（不是 Edge app 窗口）：主界面复用本机 WebView2 渲染，桌面歌词/托盘/窗口是原生 WPF/Win32；后方仍由本地 Node 后端提供音乐 API。

## v1.1.0 更新：手机版上线（移动网页 + Android APK）

### 手机网页版（同 Wi‑Fi，服务器是电脑上的听潮）
- 手机页保持 390px 纵向布局，底部 5 tab：**今日 / 发现 / 搜索 / 歌单 / 数据**；歌词从迷你播放器/歌词按钮打开。
- **今日想听**：复用 `buildTodayFeed`；手机首次本地 library 为空时 `allowColdStart:true`（桌面 TodayView 也放宽），仍用默认主语言/曲风搜索 + 真实日推生成 10 首（同频6+新海域4）和今日歌单。实测 fresh 手机 context：coldStart=true、REC 10、日推 32、4 张歌单、10 picks。
- **听歌数据**：手机 origin 单独的 `tide.library.v1` + `tide.stats.v1`（与桌面 45800 端口 localStorage 分开）。`usePlayer.onPlayed` 记录 history/plays；`player.playing && !loading` 每 5s recordListen。数据面板：4 张卡、7 天柱、听歌时钟、常听歌手、最常听歌曲、空态。实测 ≥5s 后显示「累计 5s / 今天 5s / 连续1天 / 播放1次」。
- **手机歌词**：复用 `AudioVisualizer`（同源 audio-proxy）；加工具行：模式 cycle（列表→单曲→…）、睡眠定时（15/30/45/60 分，到点暂停）、喜欢按钮。实测 canvas 692×80 非透明 9590、analyser 97 非零 max155；模式按钮列表→单曲；睡眠推时间后 paused；喜欢后 favorites=1。
- **配对二维码**：桌面 设置 → 手机端 开启后，每个 LAN URL 旁显示二维码（新增 npm `qrcode@1.5.4`，SettingsView 动态 import，`mobile-qr-box`）。实测 3 个 URL → 3 张 QR（naturalWidth>0）。多网卡会多张，逐个试。
- **PWA 细节**：新增 `tide-icon-192.png`/`tide-icon-512.png`，manifest 加 id/scope/display_override/categories，mobile.html 加 apple-mobile-web-app-title 等。注意：LAN 是 http://192.168..，不是安全上下文 → 不注册 service worker，不能完整“安装 PWA”，可直接用浏览器打开并「添加到主屏幕」为快捷方式。

### Android APK（Capacitor 7.6.11 外壳）
- 新 `mobile-app/`：`capacitor.config.json` (appId com.tidemusic.mobile, appName 听潮 TideMusic, server.cleartext true, allowNavigation ['*'], allowMixedContent true)；`www/index.html` 是连接器页面：粘贴电脑设置里带 token 的 LAN 链接 → 校验 `http/https + /mobile.html` → 跳转；localStorage 记住上次 URL，提供「继续连接 / 换一台电脑」。实测 Playwright：无效输入报错；有效链接进入手机标题；savedHost/input 保存；change 清空。
- Android 工程：`mobile-app/android`；AndroidManifest `android:usesCleartextTraffic="true"`（LAN HTTP），INTERNET 权限，app icon 换成听潮 icon（所有 mipmap/adaptive foreground + #062C3E background）；versionName 1.1.0 / versionCode 2；签名配置使用 `tide-release.jks`（`keystore.properties`）。
- 构建环境（本机，未装 Android Studio）：JDK21 + Android cmdline-tools（tools/android/sdk，platform-tools / android-35 / build-tools 35.0.0）+ Gradle 8.11.1。项目路径含中文，需 `mobile-app/android/gradle.properties` 加 `android.overridePathCheck=true`。`gradlew.bat assembleRelease --no-daemon --console=plain`。
- APK 是**连接器壳**，不是离线播放器：手机和电脑同一 Wi‑Fi、电脑上听潮需开着并开启了手机访问；电脑 IP 变化需「换一台电脑/重新配对」；手机端 stats/library 独立于桌面。
- 未在真实 Android 设备/模拟器上安装（本机没有手机/模拟器）；用 apkanalyzer / apksigner / 连接器网页测试做了静态与逻辑验证。

## v1.0.0 更新：收官版 · 音频可视化、听歌数据与效率功能

### 歌词页实时音频可视化
- 新 `/api/audio-proxy?u=`（gate 前）：同源、支持 Range 的音频中转（HEAD 200 audio/mpeg 8,945,229B；Range → 206、Content-Range `bytes 0-1023/8945229`、CORS `*`、Accept-Ranges）。原因：Web Audio `createMediaElementSource` 对跨域音频会静音/读不到数据。`usePlayer` 的 `audio.src` 现在改为 `/api/audio-proxy?u=<encodeURIComponent(songUrl)>`，不改变原有播放功能。
- 新 `src/lib/audioFx.js`：WeakMap 单例 AudioContext / MediaElementSource / AnalyserNode（fftSize 256, smoothing .82）；在用户点击 `playQueue` / `playAt` / `togglePlay` 时 prime/resume，满足自动播放策略。
- 新 `AudioVisualizer.jsx`：44 根圆角频谱柱 + 顶部流光，`getByteFrequencyData` 真实频谱；播放时 rAF + 阻尼平滑，暂停/未播放画静态低幅波（不空转 rAF）；若浏览器无 analyser 或连续全零 28 帧则回退节拍呼吸动画。放在歌词面板左侧唱片/歌曲信息下方、进度条上方。实测 Analyser 221 帧中 217 帧非零、max=156、canvas 660×108 非透明像素 11358（mock 公共 MP3 通过代理播放时）。

### 听歌数据页（侧栏「听歌数据」）
- 新 `src/lib/stats.js`：localStorage `tide.stats.v1`，`{totalSeconds,totalPlays,days:{date:{seconds,plays}},hours:[24],tracks:{id:{track,seconds,plays,lastAt}},artists:{...}}`；`recordPlay` 在 `handlePlayed` 时计数，`recordListen` 在 `player.playing && !player.loading` 时每 5 秒累加（`dt` clamp15s）；`lastNDays` / `listeningStreak` / `formatListeningTime` (5s → `5s`，不足 60 秒不再显示 0m)。
- 新 `StatsView.jsx`：6 张总览卡（累计时长/今日/连续天数/播放次数/已听歌曲/近7天）、最近7天柱状图、24 小时听歌时钟、最常听歌手条形、最常听歌曲（点击重播）、口味语言/曲风分布；无数据有空态+去今日想听。实测 5s 后 `totalSeconds=5,totalPlays=1`、6 卡 / 7 天 / 24 格 / 1 歌 1 歌手；清空后空态。

### 睡眠定时 + 键盘快捷键
- `PlayerBar` 新增月亮按钮「睡眠定时」：弹层 15/30/45/60 分钟；开关后按钮显示剩余分钟，到点自动 `togglePlay()` 暂停（不退出）；测试把 Date.now 前推 16 分钟，audio paused=true；再按 Space 恢复。
- `App` 全局键盘快捷键（输入框/登录弹窗不触发）：Space 播放/暂停（防 key repeat）· ←/→ 快退/快进 5 秒 · ↑/↓ 音量 ±5% · L 开关歌词面板。实测 → 后进度 +5.3s。Settings 关于卡有提示。
- 侧栏版本改为 v1.0.0 · 海风正式版，About 同步。

## v0.5.0 更新：今日想听 + 滚动条修复

### 今日想听（新侧栏版块）

- 侧栏「聆听」新增 **今日想听 · Daily picks**（Compass 图标，位于纯享播放/心动歌单之间）。`TodayView` + `src/lib/today.js` 独立模块，数据缓存在 `localStorage tide.today.v1`（含日期，同一天复用）；「换一批」用 `Date.now()` 做 seed 并传 `excludeIds`（上一批推荐 + 亲制歌单里的歌）。
- 页面结构：hero（日期/问候/配比/今日配方/换一批）→ **今日日推**（网易云 / QQ `sourceRecs` 的 daily 原始池，合并去重、TrackRow 列表、播放全部/展开全部；未登录显示连接按钮）→ **小潮推荐歌曲 10 首** → **今日推荐歌单**（拼图封面卡：今日想听·小潮精选 10 首 / 同频新歌 8 首 / 新海域 8 首，有日推时再 + 今日日推 12 首；点开卡片展开 TrackRow 详情 + 播放全部）。
- **Agent 改造**：新 `TODAY_WEIGHTS = {artist .22, language .18, genre .22, novelty .18, recommendation .14, era .06}`；`chooseExploration()` 从口味里挑低占比曲风（≤25%）+ 小语种（≤20%），每天 seed 轮换探索查询（今日示例：古典/器乐、电子 × 韩语）；候选来自 3 位常听歌手搜索、主语言/主曲风搜索、探索查询、双源日推。
- **两路推荐**：`taste` 6 首（作者/语言/曲风/年代加权，每人最多 1 首）+ `explore` 4 首（必须新作者 + explore 分 = 42% 新作者 + underGenre 26% + underLang 18% + 随机 14% + 主题加分 genre 18 / lang 25，每人最多 1 首、同曲风最多 2）。实测：10 首/10 位不同作者，语言 欧美6/华语3/日语1，探索给了 TypeD/酷客音乐（钢琴纯音乐）+ BIGBANG/EXO（韩语）。不足 8 首才逐级回退填充。
- 用 CDP route mock 6 首 `source-recs?source=netease` 验证日推 UI：`.today-daily-list .track-row` 6 行、计数/播放全部/展开全部出现；unroute + 清缓存重生成回真实 feed（登录过期 → daily 0）。播放与歌单详情点击也测了。

### 滚动条修复

- 原因：`.content` 是 `flex:1; overflow-y:auto` 且 workspace 高 100vh，滚动区一直到底；`.player-bar` 是 `position:fixed; bottom:0; height:96px` 盖在上面 → 轨道/内容可能伸到歌曲条下面。
- 修复：`.content { min-height:0; padding: 8px 34px 24px; margin-bottom:96px; overscroll-behavior:contain; scrollbar-gutter:stable; }`；`.sidebar { height: calc(100vh - 96px); padding: 26px 18px 26px; }`（原先 100vh + padding-bottom 118）。
- CDP 几何验证（client vh=885）：content top 75 / bottom 789、player top 789 / h 96、sidebar h 789 bottom 789 → 滚动条与 side 都在播放条上沿结束。

## v0.4.0 更新：托盘右键变成控制板

- 系统托盘右键不再只有 4 行文字：顶部是 `TrayMenuPanel` 自绘控制板——`♪ 歌名 — 歌手` + 一排 4 个大图标按钮（上一首 / 播放暂停 / 下一首 / 喜欢）。无歌时显示「还没有在播放的歌」并禁用按钮；播放中显示暂停图标，暂停时显示播放图标；喜欢状态为粉红实心 ♥ / 「取消喜欢」，未喜欢为空心 ♡ /「喜欢」。
- 下方菜单：**播放模式 · 列表循环**（子菜单：单曲循环 / 列表循环 / 随机播放，勾选当前）、显示主界面、最小化到托盘（主窗可见时）、开启/关闭桌面歌词、锁定/解锁桌面歌词、设置、退出听潮。设置会把主窗口显示出来并跳到 Settings；无歌时按钮禁用；每次右键 `Opening` 按最新 `_lastState` 重建。
- 前端 bridge：`playerState` 增加 `favorite` / `playMode`；native command 增加 `favorite` / `setPlayMode` / `openSettings`；`usePlayer` 增加 `setPlayMode`；`SendCommand` 增 string 重载。用 `favoriteToggleRef` 避免旧闭包。
- WinForms 在 192 DPI 进程中按设备像素：TrayMenuPanel 用 `CreateGraphics().DpiX/96` 得 uiScale=2，所有坐标/宽高（286×84 → 572×168、按钮 84×76、间距 20）乘之；否则标题会被裁掉、按钮只剩一半大。实测 200% DPI 菜单 633×460/504。
- 测试：CUA 在真实 ContextMenuStrip 里 invoke「喜欢」→ favorites 0→1，重开菜单变实心粉心 +「取消喜欢」；展开播放模式 → 随机播放 → 主界面 aria 变随机；invoke「设置」→ `.settings-view` 出现且主窗 isOnScreen true。
- 调试桥：`trayMenu.preview` 可从 WebView 触发菜单 `Show(Point)` 用于自动化截图（正常使用是右键托盘）；`TrayMenu.Opened` 日志记录菜单/面板尺寸做 DPI 验证。

## v0.3.1 更新：解锁图标变成悬浮开锁键

- 锁定时不再显示 78×38 的深色「解锁」胶囊：`UnlockWindow` 改为 **46×46 的透明热区**，水平居中在歌词窗顶部上方，只有一枚开锁图标（Segoe MDL2 `E785`，无文字/无胶囊）。
- 平时 opacity=0 且 WS_EX_TRANSPARENT（完全不阻挡点击）；UnlockWindow 内 45ms DispatcherTimer 读局部/全局 `GetCursorPos`，鼠标进入热区才取消穿透并淡入图标（110ms），移开淡出（160ms）并恢复穿透。
- 点击图标 still => `SetLyricsLock(false)`；隐藏歌词/解锁后小窗自动隐藏。托盘解锁仍在。

## v0.3.0 更新：心动算法 2.0、桌面歌词、统一播放模式

- **心动歌单 2.0**：候选池 = 4 位常听歌手搜索 + 主语言/主曲风搜索 + 双源每日推荐。每首按「作者 30% · 语言 20% · 曲风 22% · 新鲜度 12% · 平台推荐 10% · 年代 6%」加权，再做多样性贪心选择：**同一作者最多 2 首**、语言上限 8、曲风上限 6，同作者/语言/曲风/来源重复会扣边际分。曲风靠 `genreOf()` 从文本 + 少量艺人风格先验推断（电子/说唱/摇滚/民谣/爵士R&B/古典器乐/国风/ACG/流行）。结果会带 `weights`、`analysis.genres`、`avgYear`；HeartView 显示权重配方；联网 Agent 的 prompt 与 API picks 也做同作者 ≤2 首保护。
- **桌面歌词颜色**：设置 →「桌面歌词外观」有 2 个原生自定义取色器（当前句主色 / 下一句颜色）+ 5 个预设（海蓝/薄荷/樱花/暖金/极光紫）+ 恢复默认；`localStorage tide.lyricsStyle.v1` 保存，通过 bridge `desktopLyrics.setStyle` 实时更新原生歌词窗（白→主色→深主色渐变）。已在日志验证 `LyricsWindow.SetStyle #FF9BC2/#F4C7DA` / `#00ffaa/...`。
- **锁定后解锁按钮**：锁定后歌词窗仍然 mouse-through（WS_EX_TRANSPARENT），另出一个置顶的 `UnlockWindow`。点它调 `SetLyricsLock(false)` 恢复可点击；隐藏歌词/解锁时小窗自动隐藏。托盘解锁仍在。（v0.3.1 起改为悬浮开锁图标，见上。）
- **统一播放模式**：删掉独立随机按钮；播放控制区只留一个模式按钮（图标随模式变 Shuffle/Repeat/Repeat1）。点击顺序：列表循环（默认）→ 单曲循环 → 列表循环 → 随机播放 → 单曲循环…（`cyclePlayMode`）。`usePlayer` 的 shuffle/repeat 语义复用，`cycleRepeat` 保留。
- 说明：本轮为桌面歌词增加了一个独立 WPF 小窗 UnlockWindow；已在真窗口（CUA）里实测出现、可见、invoke 解锁成功。

## v0.2.1 更新：修滚动卡顿 + 启动再加速

- **滚动卡顿根因**：v0.2.0 默认 `--disable-gpu`（软渲染）+ CSS 毛玻璃 `backdrop-filter` 会把滚动压到 ~119ms/帧(~8fps)。**v0.2.1 默认改回流畅优先（GPU 加速）**，并移除了全部 7 处 backdrop-filter（保留半透明递进/高光层次）。实测滚动 8.3ms/帧，无 >50ms 帧。
- **性能模式设置**：设置 →「性能模式」可选 **流畅优先（GPU，默认）** 或 **省内存（软件渲染）**，切后重启生效。省内存模式去 backdrop-filter 后滚动约 24–29ms/帧（不是之前的 119ms），内存约 WS 1.28GB / Private 626MB；流畅优先约 WS 1.40GB / Private 1.13GB。默认流畅优先。
- **启动**：后端与 WebView2 controller 初始化改为并行；`server/standalone.cjs` 启用 Node `module.enableCompileCache()`，Netease SDK require 从 ~1.9–2.9s 降到后续 ~1.2s。`MainWindow` 一开头拿 backendTask 不等，先建 WebView2。
- 仍保留：MemoryUsageTargetLevel=Low、低耗 CSS 无 infinite 装饰动画、懒创建 LyricsWindow、单实例、懒加载 ncm/QQ、先渲染缓存 state 再验证。

## v0.2.0 更新

- **启动**：Node 后端先 listen（~30ms 返回），Netease/QQ 音乐库改为首个需要它们的 API 请求时再 lazy 加载；/api/health 与无 verify 的 /api/state 立即响应；前端先用缓存 state 渲染，1.2s 后再后台验证账号。实测冷启动 App.OnStartup→NavigationCompleted 从 ~3.8-5s 降到 ~2.6s；`LyricsWindow` 改为首次打开桌面歌词时才创建；新增单实例（第二实例只是通知已运行窗口 ShowMain 后退出，不再多开进程/后端）；托盘图标左键单击显示主窗口。
- **内存**：WebView2 `MemoryUsageTargetLevel = Low`；低耗 CSS 关闭装饰性 infinite 动画（空闲 CPU 从 ~3s/5s → ~0-0.1s/5s）；当时默认 `--disable-gpu`（**v0.2.1 起改回 GPU，省内存需在设置选**）。WebView2 低内存参数矩阵实测 baseline 最省（--in-process-gpu / --single-process / low-end-device-mode 都更差，所以不采用）。v0.2.0 时测：TideMusic + WebView2 总 WS ~1.15GB / Private ~0.68GB；Node ~0.1GB。（大头是 Chromium 引擎。）
- **小潮 Agent 双模式**：设置页「小潮 · 聆听 Agent」可选择 **本地算法（离线，无需 API）** 或 **联网 Agent（OpenAI 兼容 API）**。可为 Base URL / Model / API Key；支持「测试连接」和「切回本地算法」。联网时把本地候选 12 首 + 口味摘要发给模型，请它挑选/排序/写 note 与每首 reason；API 失败自动回退本地并显示警告。配置在 `%APPDATA%\TideMusic\data\ai-config.json`（若该目录不可写回退到 `tidemusic\.tidemusic-ai-config.json`）；GET 永远只返回 hasKey，不回传 key。默认 DeepSeek：`https://api.deepseek.com/v1` + `deepseek-chat`（任何 OpenAI 兼容 `/chat/completions` 都可）。
- **手机端第一步**：`mobile.html` 独立移动版页面（390×844 移动优先布局）：首页/歌单卡、双源搜索、点歌队列播放、底部迷你播放条、全屏歌词。Vite 多入口构建：`index.html` + `mobile.html`。设置 →「手机端（同一 Wi‑Fi）」可开启/关闭 `0.0.0.0:45801` LAN listener；链接带随机 token → 校验后写 HttpOnly cookie，之后手机 API 需 cookie；未配对 403/401；默认关闭。同一 Wi‑Fi 手机浏览器打开设置里显示的链接即可共用 PC 登录与后端。还**不是 APK**（本机无 Android SDK/Gradle），下一步可用 Capacitor/TWA 封装同一 mobile 页面。

## 启动

双击桌面快捷方式 **「听潮 TideMusic」**（现指向 `windows\bin\Release\net8.0-windows\TideMusic.exe`，图标取自带 exe 图标）。

- 首次启动约等几秒（本地后端要初始化），随后打开 WPF 窗口（标准标题栏，不是浏览器/无地址栏 Edge 窗口）。
- 主窗口点右上角关闭 = 最小化到系统托盘；右键托盘图标可显示主窗口 / 桌面歌词 / 锁定桌面歌词 / **退出听潮**。退出时自动结束它拉起的 Node 后端。
- 后端由 exe 自动隐藏启动（`server\standalone.cjs`，仅 `127.0.0.1:45800`，QQ 内部服务用随机 localhost 端口）。
- 需要：Windows 最近版本自带的 **WebView2 Runtime**、**.NET 8 Windows Desktop Runtime**、Node.js 24+（这台电脑都已安装；exe 在 `windows\bin\Release\net8.0-windows`，也可复制到别处但需能向上/同级找到 `server\standalone.cjs` 与 `dist`）。
- 旧的 `launcher\start-tide.ps1` / `TideMusic.vbs`（Edge app 窗口 + 画中画歌词）仅留作浏览器回退，不是当前入口。

## 主要功能

- **纯享播放**：搜遍网易云 + QQ 音乐；两边歌单可分开看、可导入本地曲库，混排同一个播放队列。
- **登录**：各自扫码登录（QQ 支持 QQ 音乐 App / 手机 QQ / 微信通道），不保存密码，Cookie/会话只在本机 `%APPDATA%\TideMusic\data`。
- **音质**：标准 128K / 较高 192K / 极高 320K / 无损 FLAC / Hi-Res 五档；默认无损。播放条显示实际到手音质，账号权限不足会按平台规则回落（320K/128K/试听）。切档会重载当前歌并尽量保留进度。
- **歌词**：播放条「歌词」按钮或点击左下封面打开全屏歌词（网易云 + QQ 音乐）；LRC 自动滚动高亮、点击某句跳转、双语翻译、自动滚动。
- **桌面歌词（原生 WPF 透明窗，非画中画）**：播放条「桌面歌词」按钮显示/隐藏「听潮 · 桌面歌词」。
  - 真正透明、无边框、**置顶**、不占任务栏；两行歌词（当前句青蓝渐变大字 + 暗色阴影，下一句淡色）和翻译；纯文字浮在桌面上（无卡片底）。
  - 鼠标悬停在歌词上才出现网易云式深色浮动控制条：上一首 / 播放暂停 / 下一首 / 快退10s / 快进10s / 歌名 / 锁定 / 隐藏。
  - 按住歌词空白区可拖动，位置记到 `%APPDATA%\TideMusic\lyrics-window.json`；Ctrl+滚轮调字号。
  - **锁定 = 真·鼠标穿透**：对歌词窗加 Win32 `WS_EX_TRANSPARENT`，点击直接落到下面的桌面/窗口；同时禁用拖动、隐藏控制条。解锁入口：右键系统托盘「听潮」图标 → **解锁桌面歌词**（或取消勾选「锁定桌面歌词」）。
  - 没有歌时显示“先播放一首歌吧”，歌词加载/无歌词有对应提示。
- **歌手详情**：点击播放条里歌名下方的歌手名 → 歌手歌曲详情页。来源歌手页 + 另一侧按歌手名搜索；可筛选来源、播放/随机、**加载更多**分页直到平台曲目结束。
- **心动歌单**：本地 Agent「小潮」综合红心、最近播放（时间衰减）、导入歌单，算出常听歌手/语种/时段，再用两边搜索+每日推荐作为候选，在本地打分抽出 12 首（双源均衡、带推荐理由与心动指数）。无需任何大模型 API Key；口味数据不出本机。
- **设置与隐私**：账号连接/断开，音质偏好，本地数据统计与清除，说明。

## 文件

- 应用入口：**WPF 原生 exe** `windows\bin\Release\net8.0-windows\TideMusic.exe`（`windows\*.cs`：`MainWindow`、`LyricsWindow`、`AppController`、`BackendManager`、`NativeLog`）；主界面用 `WindowsFormsHost` 包 WinForms WebView2。
- 后端：`server/index.cjs`（Express + 官方第三方 API 库 NeteaseCloudMusicApiEnhanced、@yakult-green-tea/qq-music-api）
- 独立后端：`server/standalone.cjs`（由 WPF exe 隐藏启动，端口 45800；也可手动前台跑）
- 前端：`src/`（React + Vite），`dist/` 为构建产物
- 图标：`public/tide-icon.*`
- 启动器：`launcher/start-tide.ps1`、`launcher/TideMusic.vbs`
- 数据：`%APPDATA%\TideMusic\data`（auth.json / qq 加密会话 / 密钥）；界面本地数据在 `tidemusic\.tidemusic-webview2\EBWebView\Default\Local Storage`（已从旧 EdgeProfile 的 localStorage 迁移）；TEMP 用 `tidemusic\.tidemusic-temp`
- 日志：`%LOCALAPPDATA%\TideMusic\logs`

## 已知说明与边界

- 本项目不是网易云/QQ 音乐的官方客户端，只是把两家的非官方第三方 API 合成一个本地 UI；请仅用于个人学习。VIP/版权权限严格按你的账号与平台接口返回，不绕过 DRM。
- Electron 45/40 在这台 Windows 11 Build 26200 上启动即崩（0xc0000005）；所以改成了 WPF 宿主 + WebView2。**主界面仍是 WebView2 网页渲染**（不是 100% 原生重画 UI）；exe/托盘/歌词窗是原生的。
- **重要环境坑**：本机（这个沙箱里）默认 `%TEMP%` 与 `%LOCALAPPDATA%\TideMusic\WebView2` 虽然 ACL 看似允许，子进程实际写不了，WebView2 controller 会 E_UNEXPECTED。现在 exe 会自动做写探针：优先用 workspace 的 `.tidemusic-temp` / `.tidemusic-webview2`，不行再回退 LocalAppData 并报错。默认给 WebView2 加 `--disable-gpu`（省约 20% 内存/零显卡占用，软件渲染）；装饰性 infinite 动画已默认关掉，只保留 loading 旋转。
- 网易云/QQ 的接口字段与可用性随上游变化；如遇单源失败，界面会显示警告，另一来源仍可用。
- 长列表（歌手页）使用 `content-visibility:auto` 减轻渲染；已移除整页滤镜（之前导致 GPU 进程约 780MB），现在浅色主题是静态换算的 CSS 颜色。
- 实测（原生版，低耗 CSS + --disable-gpu）：本地 Node 后端 ~97-111MB；TideMusic.exe + 它的 WebView2 子进程合计 WorkingSet **≈1.26GB**（此前 Edge app 版本约 1.35GB、WPF 带全套动画时 1.59GB）；空闲 5 秒 CPU 增量 **≈0-94ms**（禁用装饰动画后从 ~3047ms 降下来）。主界面仍不是轻量原生控件，内存主要由两个 Chromium WebView2 进程（browser/renderer）贡献；若要求 <200MB 需要把 UI 完全原生重写，当前没做。
- QQ 音乐登录暂未连接（用户选择暂不连）；QQ 相关代码已按文档实现并验证了二维码创建/轮询与接口返回结构。

## 常用命令

```powershell
npm run build         # 构建前端到 dist
node server/standalone.cjs   # 前台跑本地后端（调试）
```

## 给朋友的分发包（v2.4.01 / Windows x64 + Android）

- 桌面：`release\TideMusic-v2.4.01-win-x64.zip`（SHA256 在旁边的 `.sha256`）。Android：`release\TideMusic-Android-v2.4.01.apk`（SHA256 在旁边的 `.sha256`）。
- 包内：自包含 .NET 8 的 `TideMusic.exe`、`dist/`、`server/`、**生产依赖** `node_modules/`（不含 electron/playwright/vite）、`runtime\node.exe`、`redist\MicrosoftEdgeWebview2Setup.exe`（官方签名安装器，仅在缺 WebView2 时用）、`使用说明.txt`、`创建桌面快捷方式.cmd`。
- 不含：`auth.json`、`ai-config.json`、`.tidemusic-*`（WebView2 缓存）、收藏/历史/API Key。朋友的账号需要在朋友电脑上自己重新扫码。
- 朋友解压后直接双击 `TideMusic.exe`（不需要装 Node.js 或 .NET 8）；SmartScreen 仍会提示未知发布者（未签名），点「更多信息 → 仍要运行」。
- 本包用临时 `TIDE_DATA_DIR` 做过干净环境自测：version 0.2.0、未登录、AI local、手机访问 off；Node 确认来自 `runtime\node.exe`。
- 手机版入口是 `mobile.html`；电脑设置 →「手机端（同一 Wi‑Fi）」里开启并显示带配对 token 的链接。不是 APK。

打包步骤（可复现）：

1. `npm run build`
2. `dotnet restore windows\TideMusic.Windows.csproj -r win-x64`，再 `dotnet publish ... -c Release -r win-x64 --self-contained true -o release\TideMusic`
3. 复制 `server/`、`dist/`、`package.json`、`package-lock.json` 到 release；在 release 里 `npm ci --omit=dev`；复制 `node.exe` 到 `runtime\`。
4. 加上 `使用说明.txt`、快捷方式脚本、`redist\` WebView2 安装器，`tar -a -c -f release\TideMusic-v1.1.0-win-x64.zip TideMusic`
5. 手机：`cd mobile-app && npx cap sync android`；`cd android && .\gradlew.bat assembleRelease`；复制 `app\build\outputs\apk\release\app-release.apk` 为 `release\TideMusic-Android-v2.4.01.apk`。

## 开发记录 / 验证

- `scratch/` 下有自动化脚本与截图（Playwright；Edge headless + 通过 `TIDE_WEBVIEW_DEBUG=1` 的 9223 CDP 连到 exe 里的 WebView2），包括双源搜索 40 条、扫码弹窗、心动歌单生成、无损/歌词、歌手页加载更多、原生歌词悬停控制条/锁定 `WS_EX_TRANSPARENT` 验证等。
- 实际网易云账号（本地扫码）验证：9 张歌单、我喜欢的音乐 126 首、无损/320K URL、LRC 歌词与翻译。
