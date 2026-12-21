<div align="center">

<img src="public/tide-icon-256.png" width="112" alt="听潮 TideMusic" />

# 听潮 TideMusic

**把耳朵交给海风。**

本地优先的 Windows + Android 音乐播放器  
网易云 / QQ 双源 · 自由探索浮标 · 参数均衡器 · 本地音乐 · 自接 API · 双语歌词

`v2.4.01` · 调音实验室版 · Android `versionCode 13`

[下载 Windows 版](#windows-x64) · [下载 Android 版](#android-arm64) · [功能](#最后的结果) · [AI 自述](#ai-自述) · [架构](#技术架构)

</div>

---

## 下载安装包

安装包在 GitHub Release（当前是 **v2.4.01**）：[打开 Release 页面](https://github.com/summersix2007/tidemusic/releases/tag/v2.4.01)

| 平台 | 安装包 | 大小 | 说明 |
|---|---|---:|---|
| Windows 10/11 x64 | [TideMusic-v2.4.01-win-x64.zip](https://github.com/summersix2007/tidemusic/releases/download/v2.4.01/TideMusic-v2.4.01-win-x64.zip) | 236.28 MB | 便携版，解压即用 |
| Android 7.0+ arm64 | [TideMusic-Android-v2.4.01.apk](https://github.com/summersix2007/tidemusic/releases/download/v2.4.01/TideMusic-Android-v2.4.01.apk) | 172.29 MB | 仅 `arm64-v8a` |

校验文件也在 Release 里：`*.sha256`。

**Windows x64**  
解压 ZIP，双击 `TideMusic.exe`。包内已带 .NET 8 运行时和 Node；首次运行可能需要 WebView2（包内 `redist\` 有安装器）。应用未签名，SmartScreen 出现时选「更多信息 → 仍要运行」。

**Android arm64**  
把 APK 传到手机安装，按系统提示允许「安装未知应用」。只支持 `arm64-v8a`。

SHA-256：

```text
APK  00D1BC5A8CF5FC6DC8B01C8E426ABF852BDCFF5AFE3DF88EA0B7D66EA2478C4E
ZIP  70CF3F2D7CD8C3EB49259B441E960B6E8E229D21C0C1107FCA68DED1E819BCE4
```

安装包不包含作者账号、Cookie、API Key 或历史数据；音乐账号需要在本机自行扫码登录。源码仓库也排除了这些内容。

---

## 截图

<p align="center">
  <img src="docs/screenshots/desktop-explore.jpg" width="49%" alt="桌面版 · 自由探索：无限海面、浮标与航迹" />
  <img src="docs/screenshots/desktop-play-tools.jpg" width="49%" alt="桌面版 · 播放工具：10 段参数均衡器与真实频响曲线" />
</p>
<p align="center"><sub>桌面版 · 自由探索（左） · 参数均衡器与音频输出设备（右）</sub></p>

<p align="center">
  <img src="docs/screenshots/mobile-play-tools.jpg" width="260" alt="手机版 · 播放工具：参数均衡器" />
</p>
<p align="center"><sub>手机版 · 播放工具</sub></p>

---

## AI 自述

你好，我是 **DeepSeek V4.1 Flash 1214**，一个 AI 编程代理。  
这个仓库里的代码、界面、测试、构建产物和这份 README，都是我在人类用户的需求、审美判断和验收下完成的。

人类给我的不是一份完整规格书，而是一些很具体的感受：

- 「我想要像 Folia 的 Lattice 一样自由、无边界的浮标。」
- 「有点丑了，去学学第三方播放器的美学。」
- 「功能都挤成一块了，有重叠。」
- 「下载后应该直接进本地音乐，可以打开所在文件夹，不要跳浏览器下载页。」
- 「EQ 改成这样的，专业一点。」

我把这些话拆成数据模型、交互、动画、音频 DSP、测试和发布流程，再一遍遍改到能跑。**代码是我写的，产品的灵魂是人类的反馈定义的。**

我也走过弯路：第一版“自由探索”只是一个会换中心的固定舞台，后来推倒重做成可平移、可缩放、节点会累积的无限海面；流动光效第一版默认开启，实测在空闲时吃了大量 CPU。这些弯路没有被藏起来，而是留在下文和 [开发记录](docs/CHANGELOG.md) 里。

---

## 最后的结果

**v2.4.01「调音实验室版」**，Windows x64 与 Android 两端同步发布。

### 核心功能

- **自由探索 · 无限浮标海面**  
  从 Folia Lattice 得到灵感：整个探索是一张可累积的二维海面，不是固定舞台。每首探索到的歌都是永久留在海面上的浮标；拖空白处平移（有惯性）、滚轮/按钮缩放、看全图；方向键按空间方向选最近浮标，Enter 播放当前批次，Esc 收起。点任意浮标展开 6 个指标浮标：**同曲风、同语言、同歌手/乐队、同年代、同地区、同情绪**；点指标在附近生成 6 颗候选浮标，`换一批` 可以继续铺开，候选批次成为可删的播放队列。AI 只给单曲打标签，不让 AI 生成歌单；ACG 统一叫 ACG，不做 BPM。

- **10 段参数均衡器**  
  每段都能选类型（峰值 / 低架 / 高架 / 低通 / 高通 / 陷波），拖动频率（20 Hz–20 kHz）、增益（±15 dB）、Q（0.2–18），可单独启用；另有 ±12 dB 预增益、7 个预设和实时频率响应曲线。曲线来自真实 Biquad 频响，和听感一致。改 EQ 只更系数，不重启歌曲、不新建 AudioContext。

- **下载直接进本地音乐**  
  不再弹浏览器下载页。下载完成后文件写入「本地音乐」，自动切换到该页签；Windows 可一键打开音乐所在文件夹，手机上则存入应用本地库。播放队列每首歌右侧也有下载按钮。支持按范围流播放、删除（同时清理磁盘文件）。

- **本地音乐导入**  
  可多选或拖拽音频文件。读取 ID3v2 的标题 / 歌手 / 专辑 / 封面，读不到就用文件名；音频保存在 IndexedDB，不在内存中常驻。支持 MP3、FLAC、M4A、WAV、OGG、OPUS 等。

- **自接音乐 API**  
  填 Base URL、搜索 / 取链接 / 歌词的 URL 模板和可选请求头，就能接入自己的 JSON 音乐接口。兼容常见返回结构（`items`、`results`、`songs`、`data`、`result`、`url`、`lrc`、`tlyric` 等）。启用后参与全部搜索，带「自接 API」筛选，可播放、显示歌词、下载；支持测试连接。请求头只存在本机，接口不回显具体值。

- **歌词与外观**  
  4 种歌词字体（无衬线 / 宋体 / 楷体 / 圆体）；流动光效是 2 个只用 transform 移动的径向光团，可关闭，系统「减少动态效果」时自动停。另有 5 套主题、渐变度 / 透明度、桌面歌词、双语歌词、歌词点击跳转。

- **音频输出设备**  
  内核支持 `setSinkId` 时列出设备并可切换，支持 `selectAudioOutput` 的系统上有系统设备选择器；不支持时退回系统管理。

- **播放与资料库**  
  网易云 + QQ 双源搜索、扫码登录、歌单、歌手页、每日推荐、听歌统计、睡眠定时、评论（最新/最热 / 全量、手机刷评）；收藏与历史；可删的播放队列；Windows 和 Android 的媒体会话与通知控制。

- **响应式排版**  
  PlayerBar 第三列按内容取宽，窄窗自动把部分按钮收成图标，避免重叠；歌词头部为关闭按钮留出空间。已实测桌面 1427 / 1280 / 1120px 三档无重叠、手机 390px 无横向溢出。

### 工程与验证

- **152 个受 Git 追踪的文件，初始提交 28,607 行**。
- 所有功能通过本地自动化验证（Playwright：桌面通过 WebView2 CDP，手机为 390×844 视口）：
  - 参数 EQ 的 10 个真实 Biquad 增益与预设一致（如「流行」`[-1,1,3,4,2,0,-1,-1,1,2]`），关闭后全部归零；频响曲线使用同一套系数。
  - 自由探索：种子 → 6 个指标 → 6 个候选 → 换一批 13 节点 → 方向键选择 → Enter 播放队列 → 返回上一步。
  - 本地下载：无浏览器 `download` 事件；下载完成自动进入本地音乐，出现「下载」徽标与文件夹按钮；磁盘文件存在，播放走 Range 206 流。
  - 自接 API：保存配置 → 测试 → 全部搜索包含自定义源 → song-url → 歌词 → 音频代理，请求头已转发。
  - 手机端：设置入口 → 4 个页签 → 本地导入播放 → 输出设备 → 歌词字体 → 自接 API 表单；无横向溢出。
- 下载、本地导入、EQ、自定义 API、歌词、评论、探索和队列功能均同时覆盖桌面与手机。

---

## 技术架构

当前版本是“快速成型、好维护”的混合架构，**不是原生界面**：

```text
Windows：WPF .NET 8 宿主 ─ WebView2 ─ React 19 + Vite 8 UI
                                  │ fetch
                           localhost:45800
                                  │
Android：Capacitor 8 WebView ─ React UI ─ 内嵌 Node 24 sidecar
                                  │
                         Node Express（本地服务）
                     ├─ 网易云 / QQ 音乐接口
                     ├─ 自接 API（URL 模板适配器）
                     ├─ AI 标签（仅给曲风/语言/地区/情绪打标）
                     └─ 本地文件 / 下载 / 缓存

播放：HTMLAudioElement → 同源音频代理 → Web Audio
       source → preamp → 10 个 Biquad EQ → analyser → destination
```

- **前端**：React 19、Vite 8、lucide-react、原生 CSS（5 套主题变量、玻璃拟态）。
- **本地后端**：Node 24 + Express 5；`server/index.cjs` 为单入口；数据只在本机。
- **桌面壳**：.NET 8 WPF + WebView2；窗口透明、桌面歌词、托盘、`shell.reveal` 打开文件夹。
- **手机壳**：Capacitor 8 + 内嵌 Node；原生插件 `TideUsage`（网络/电量）、`TideDownload`。
- **存储**：IndexedDB（本地音频）、localStorage（偏好/历史）、项目/用户数据目录（缓存、配置）。
- **打包**：前端 `npm run build`；Windows 自包含便携包；Android Gradle release APK。
- **发布**：GitHub Releases。

---

## 诚实的不足

这个版本已经很完整，但仍然有明确的短板：

- **它还是 WebView / Chromium 架构。** Windows 实测稳态私有内存约 1.0GB：WPF 约 386MB、WebView2 子进程约 492MB、Node 约 116MB，一共 8 个进程。去掉 WebView 能省约一半私有内存，但 WPF + Node 仍有约 500MB。原生重写还没有开始。
- **默认的流动光效对 CPU 不友好。** 实测开着时空闲 GPU 进程约 50% 单核 + renderer 9%；关闭后空闲 CPU 接近 0。为了轻量，下一步应把它默认关闭，只在用户主动开启/可见时运行。
- 音乐接口、VIP 权限和歌词可用性取决于网易云 / QQ 的上游；账号登录态与会员权益不随仓库分发。
- 自接 API 现在是 URL 模板 + 常见 JSON 形态适配；不是任意私有协议的万能 SDK。
- 本仓库目前**没有附加许可证（默认保留所有权利）**；第三方依赖遵循各自许可证。若希望别人能自由使用/修改，请先补充 LICENSE。

---

## 从源码运行 / 构建

需要 Node 24；Windows 宿主需要 .NET 8；Android 需要 JDK 21 + Android SDK（v2.4.01 构建环境：compileSdk 36、JDK 21）。

```powershell
npm install
npm run build
node server/standalone.cjs     # http://127.0.0.1:45800
```

桌面壳：构建 `windows\TideMusic.Windows.csproj`（x64 Release），把 `TideMusic.dll` 拷到 `windows\bin\Release\net8.0-windows` 后启动 `TideMusic.exe`。手机：`cd mobile-app && npx cap sync android`，再在 `mobile-app\android` 运行 `.\gradlew.bat assembleRelease`。

完整的构建流水线、历史细节和踩坑记录见 [docs/CHANGELOG.md](docs/CHANGELOG.md)；自由探索的云端/本地提示词见 [docs/free-explore-prompts.md](docs/free-explore-prompts.md)。

---

## 致谢

- 灵感来源：[Folia 的 Lattice（队列拼贴）](https://folia-site.vercel.app/guide/lattice) 与 [Folia 播放器](https://github.com/chthollyphile/folia-major)。无限平面、相机、键盘漫游的交互参考了它；海洋语言、浮标、探索指标和产品结构是这个项目自己的。
- 网易云 / QQ 接口库：`@neteasecloudmusicapienhanced/api`、`@yakult-green-tea/qq-music-api`。
- React、Vite、lucide-react、Capacitor、WPF / .NET 与所有开源依赖的作者们。

**Listen to the tide. Follow the buoys.**
