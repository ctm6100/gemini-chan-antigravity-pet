<p align="center">
  <img src="assets/logo.png" alt="Gemini-chan" width="104" />
</p>

<h1 align="center">Gemini-chan &amp; Claude-chan for Google Antigravity</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Code-MIT-7964bd?style=flat-square" alt="Code license MIT" /></a>
  <img src="https://img.shields.io/badge/Version-2.0.0-7964bd?style=flat-square" alt="Version 2.0.0" />
  <img src="https://img.shields.io/badge/Zero%20Context%20Tokens-7964bd?style=flat-square" alt="Zero Context Tokens" />
  <img src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-7964bd?style=flat-square" alt="macOS · Windows · Linux" />
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  让 Gemini-chan 或 Claude-chan 陪伴在你的侧边栏或桌面上。<br />在自动模式下，任务中途切换模型时，还能看到她们击掌交接工作。
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696"><img src="docs/images/x-demo-54s.webp" width="880" alt="Antigravity 完整演示：侧边栏与桌面上的 Gemini-chan 和 Claude-chan" /></a>
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696">在 X 观看有声完整演示（54 秒）</a> · <a href="https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet/releases/tag/v2.0.0">下载 v2.0.0</a>
</p>

## 核心亮点

- **原生侧边栏 + 可选桌面悬浮桌宠。** 基于 Antigravity 官方插件格式（`plugin.json`、`hooks.json` 中的 6 个生命周期钩子，以及辅助面板 sidecar），并附带可选的 Electron 桌面浮窗。关闭**窗口置顶**时，桌宠与两个圆盘会在 macOS、Windows（Windows PowerShell）和 Linux X11（需安装 `xprop` 且支持 `_NET_ACTIVE_WINDOW`）上自动跟随当前激活的 Antigravity 窗口；Wayland 或不支持窗口焦点检测的系统则按常规窗口层级显示。开启**窗口置顶**后可保持悬浮在其他应用之上。升级会保留原有设置。Gemini-chan 为非官方同人项目。
- **双看板娘，37 种动作。** 在**动作 → 角色**或桌面右键菜单的**角色**中选择**自动**即可跟随当前会话所用模型，也可以固定让 Gemini-chan 或 Claude-chan 常驻屏幕。两位角色各自拥有专属台词与服装；Claude-chan 使用 14 组核心动画映射全部 37 种动作。
- **双人联动演出。** 任务中切换模型时会触发击掌交接，额度耗尽时会触发换班，当 Gemini 与 Claude 同时在不同会话中干活时还会触发同框联动场景。
- **四套侧边栏配色。** 在**设置 → 侧边栏 → 配色主题**中可选 **Google**（默认）、**原生**、**极光**或**樱花**，并自动跟随宿主应用的浅色/深色模式。
- **等效 API 价值估算。** 可独立于额度圆盘选择**自动**、**Gemini** 或 **Claude/GPT**，查看本会话与本轮周期的估算费用及缓存节省。点击周期标签即可在**每周**与 **5 小时**之间切换。
- **实时模型额度 & 上下文（CTX）双圆盘。** 零 Token 消耗追踪原生的 Gemini 与 Claude/GPT 每周及 5 小时额度，并实时显示当前会话上下文用量（`已用 / 上限` 与缓存命中率）。点击侧边栏任意额度行即可绑定桌面额度圆盘，点击任意桌面圆盘可展开或收起详情卡。
- **周额度分段与今日底线。** 在侧边栏**设置 → 通用 → 周额度分段**中可选**按每周使用日**、**自定义格数**或**关闭**。“按每周使用日”默认勾选全部 7 天；按需勾选你的使用日后，进度条和桌面每周圆盘会按天数分段，并标出需为后续使用日预留的底线。若重置时间在当地时间早上 6 点及以后，重置当天会计入。与底线相差至少 5 个百分点时会显示**今日余**或**超支**。“自定义格数”支持设置 2–20 段。
- **灵活的显示模式（支持仅显圆盘）。** 可独立开关**显示桌宠**、**显示额度圆盘**和**显示上下文圆盘**，两个圆盘可在桌面任意拖动。隐藏角色即可只留双圆盘，隐藏圆盘即可只留桌宠。
- **内置 English、简体中文、繁體中文与日本語。** 在侧边栏或桌面菜单中随时切换语言，覆盖全部界面、菜单、仪表盘明细与全部 37 种动作台词库。
- **安静的彩虹微光气泡 & 轻柔风铃音效。** 统一深石板色配柔和 Gemini 彩虹边框的气泡，只在关键任务与额度节点提醒，不刷屏。可选 Web Audio 音效在摸头、工作戳一戳和任务完成时播放轻柔的风铃/马林巴提示音。
- **互动反馈 & 桌面玩具。** 待机时可摸头，工作时戳她会有“正在赶工”的即时反应，还可以在桌面拿出**羽毛逗猫棒**或**毛线球**互动。随时固定任意动作，点一下 **↺ 自动** 即可恢复跟随 Antigravity。
- **零提示词占用 & 易于扩展。** 所有钩子、额度和上下文追踪均在本地完成，不注入模型提示词。可通过 `custom-quotes.json` 自定义多语言台词（English、简体中文、繁體中文、日本語），或在 `actions.json` 中扩展新动作。

## 快速安装

需要支持 sidecar 的 **Antigravity 桌面端**、**Node.js 22.12 及以上版本**，以及已登录并在 `PATH` 中可用的 **[Antigravity CLI](https://antigravity.google/docs/cli-plugins)（`v1.5.22` 及以上，用于 `agy usage` 查询额度）**。Windows 用户请使用下方**方式 3（`.\scripts\install.ps1`）**——`agy plugin install` 默认保留 POSIX 的 `./scripts/run-hook.sh` 钩子入口，而 Windows 安装脚本会自动将 `hooks.json` 配置为调用 node。

### 1. 通过 CLI 安装 · macOS 和 Linux

```sh
agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet
```

重启 Antigravity。在对话的 Overview 面板中打开 **Plugins → Gemini-chan** 即可在侧边栏启动。如果插件处于禁用状态，运行 `agy plugin enable gemini-chan` 并重启应用。

### 2. 让 Antigravity 智能体帮你安装 · macOS 和 Linux

把下面这句话复制到 Antigravity 对话中，并在提示时批准终端命令：

```text
Install Gemini-chan by running agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet, then tell me where to open her panel.
```

### 3. 通过 Release 压缩包或本地克隆安装

对于 **v2.0.0**，解压 `gemini-chan-antigravity-pet-v2.0.0.zip`，在包含 `plugin.json` 的目录打开终端，跳过下面的 Git 命令，直接运行对应平台的安装脚本即可。升级前请先退出 Antigravity 和桌面桌宠。你的偏好设置、自定义台词与皮肤包都保存在独立的数据目录中，不会丢失。

如果你更习惯从源码仓库安装，先克隆仓库：

```sh
git clone https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet.git
cd gemini-chan-antigravity-pet
```

**macOS 和 Linux**

```sh
chmod +x scripts/run-hook.sh
sh scripts/install.sh
```

**Windows PowerShell**

```powershell
.\scripts\install.ps1
```

如果 Windows 执行策略拦截了脚本，可以仅对当前进程临时放行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

安装脚本会将原生插件复制到 `~/.gemini/config/plugins/gemini-chan/`（macOS 和 Linux）或 `%USERPROFILE%\.gemini\config\plugins\gemini-chan\`（Windows）。更新时只需解压新版 ZIP 或在克隆目录拉取最新代码后重新运行安装脚本，完成后重启 Antigravity。

### 更新提醒

Gemini-chan 会访问公开的 GitHub Releases API 检查是否有新的稳定版本。该只读请求不需要任何凭据，本地共享缓存会将自动检查频率限制为每 24 小时一次。可在**设置 → 侧边栏 → 检查新版本**关闭自动检查并隐藏横幅；点击**立即检查**会跳过缓存（即使已关闭自动检查也可手动检查）。

横幅支持一键复制更新命令、打开发布说明或忽略当前版本（直到有更高版本发布）。Windows 用户请在原仓库检出目录的 PowerShell 中运行复制的命令。

### 常见问题排查

如果在 Windows 上 Gemini-chan 静止不动，可能是系统关闭了**动画效果**（`prefers-reduced-motion: reduce`）。请在 Gemini-chan 侧边栏打开**设置 → 通用 → 忽略系统减少动画设置**以启用 WebM 播放。

## 桌面悬浮桌宠（Electron）

如果尚未安装 Electron，可在侧边栏点击**复制桌宠安装命令**，粘贴到终端中运行，将 Electron 安装到 `~/.antigravity-gemini-chan/desktop-runtime/`。如果是源码检出目录，在仓库根目录（需 Node.js 22.12+ 与 npm）运行：

```sh
node scripts/setup-desktop.mjs
```

### 无界面 CLI 与 ACP 宿主（如 `agy` CLI、T3 Code）

不打开 Antigravity IDE 侧边栏也能运行桌面桌宠——例如在终端使用 `agy` CLI，或配合 **T3 Code** 等无头 ACP 客户端：

- **钩子自动注册**：`./scripts/install.sh`（或 `node scripts/install.mjs`）会自动将 `gemini-chan` 合并注册到已存在的 T3 Code Antigravity provider `plugins.json` 中，不重复复制资源（没有 `~/.t3` 的机器不受影响）。如需注册到自定义 ACP 配置目录，运行 `node scripts/install.mjs --register-config /path/to/config`。
- **命令行控制**：运行 `node scripts/start-desktop.mjs`（支持 `start | stop | toggle | status`，或 `npm run desktop`）即可在终端启停悬浮桌宠，也可以在右键菜单开启**随 Antigravity 自动启动**。

### 操作与快捷键

- 在 Gemini-chan 侧边栏点击**桌宠**可暂隐或恢复桌面悬浮层。若当前只显示了圆盘，首次点击会同时把 Gemini-chan 与圆盘一起显示出来。
- 侧边栏与桌面菜单中的**动作**列表仅展示当前看板娘自己的动画（Claude-chan 14 个，Gemini-chan 37 个），自动事件仍可复用相关动画。
- **随 Antigravity 自动启动**默认为关闭。在**设置 → 桌面显示**或桌面右键菜单中开启后，会在会话启动或打开侧边栏时自动拉起桌宠，并与 Antigravity 进程绑定、随宿主一同退出。点击**关闭全部桌面浮窗**会暂停自动启动，直到下一次会话或重启 Antigravity。
- 运行中按 **⌘⇧G**（macOS）或 **Ctrl+Shift+G**（Windows/Linux）可快速切换显示/隐藏，也可以通过系统托盘菜单隐藏、显示或退出。
- 从侧边栏启动的桌面桌宠会在 Antigravity 关闭时自动退出。本地开发时可在 `desktop/` 目录执行 `npm install`；若缺少 Electron 二进制文件，运行 `node node_modules/electron/install.js`，再执行 `npm start` 启动。
- 桌宠与两个圆盘的位置分别保存在共享运行目录下的 `unified-config.json` 中。Linux 环境建议使用带合成器与系统托盘的 X11 会话或 XWayland。

### 显示模式与双圆盘

- 打开**设置 → 桌面显示**或桌面右键菜单，可自由组合开关**显示桌宠**、**显示额度圆盘**和**显示上下文圆盘**（支持仅显圆盘或仅用侧边栏）。开启任意桌面项会自动启动 Electron，全部关闭则自动退出。
- 每个桌面浮窗右键菜单的第一项只隐藏该元素本身。**隐藏猫娘**或**隐藏 Claude-chan**会保留所有已启用的圆盘（包括设为**单击显示**的圆盘）。要彻底退出 Electron，请点击任意右键菜单底部的**关闭全部桌面浮窗**或托盘菜单。侧边栏与桌面端通过 `unified-config.json` 共享配置。
- 两个圆盘初始停靠在 Gemini-chan 身旁并跟随移动，拖动后即可自由停放桌面任意位置。右键或托盘菜单中选择**恢复桌面默认位置**即可复位并重新停靠。**设置 → 布局位置**可将气泡和停靠圆盘切换到另一侧。在侧边栏点击状态下拉菜单可固定任意姿势，随时点 **↺ 自动** 恢复跟随 Antigravity。
- 将任一圆盘设为**单击显示**后，摸头即可切换其显示。关闭桌宠时，已启用的圆盘仍保持可见。默认的**贴边缩进**为 0，Gemini-chan 可移动到屏幕最左右边缘；调大**贴边缩进**可在左右两侧留出边距（随桌宠尺寸缩放）。**在程序坞/任务栏显示图标**可控制应用图标显示。

### 侧边栏读数说明

| 指标 | 说明 |
| --- | --- |
| **本会话** | “自动”汇总本会话所有已记录调用；在 API 卡片上选择 Gemini 或 Claude/GPT 可同时筛选两行数据与明细。 |
| **本轮周期** | 汇总所选模型组在本地各会话中的调用（“自动”跟随当前模型）。周期默认显示**每周**并记住你上次的选择（包括 **5 小时**）。 |
| **缓存命中 / 缓存节省** | 左侧显示缓存命中的输入 Token 数；右侧估算这部分读取若按常规输入单价计费原本需要多花多少钱。 |
| **上下文** | 当前活跃的上下文窗口，其中的缓存命中率对应最近一次调用。 |

金额估算基于[公开文本 API 价格](scripts/api-value.mjs)和本地用量记录，与你的实际账单或订阅余额可能存在差异。未匹配到单价的调用仍会计入 Token 并做标记。不包含缓存存储费；Claude 缓存写入按 5 分钟费率计算。

**模型额度**默认跟随当前模型。点击组名可预览另一组模型，或在**设置 → 侧边栏 → 显示全部模型额度**中全部展开。点击每周或 5 小时**进度条**可绑定桌面圆盘；切换 API 统计周期或预览其他模型组不会改变已绑定的圆盘。

### 实时模型额度 & 上下文（CTX）

标准尺寸下两个圆盘直径均为 52 CSS 像素，上方显示主读数，下方显示简短本地化标签。打开一个圆盘的详情卡时会自动收起另一个。

- **额度圆盘：** 点击侧边栏**模型额度**卡片中的任意每周或 5 小时条目（或在桌面菜单的**额度圆盘**中选择组别与周期）即可绑定桌面圆盘。Sidecar 通过已登录 Antigravity CLI 的 `agy usage --json` 读取额度（不支持 `usage` 子命令的旧版 CLI 会自动回退到 `agy -p /usage --output-format json`）。点击圆盘可展开额度卡并刷新；此外还会在启动时、每轮对话结束时、手动刷新时以及每 15 分钟自动刷新。若刷新失败，上一次成功获取的读数会保留显示最多 20 分钟。Sidecar 会优先检查[默认 CLI 安装路径](https://antigravity.google/docs/cli/tutorial/)，其次查找 `PATH` 中的绝对路径目录，最后在 Windows 上回退检查 `%USERPROFILE%\.gemini\bin\agy.exe`。
- **上下文（CTX）圆盘：** 侧边栏**上下文**卡片显示当前模型、分类占比、缓存命中率与容量，并提供桌面圆盘开关。可在**设置**中选择将**百分比**或 **Token 数**作为主读数。详情卡与悬浮提示会展示 Token 数与上限、百分比、缓存命中率以及四种颜色分类。CTX 在本地追踪当前活跃的侧边栏会话（包括空会话 `0 / 512k`），在侧边栏上报之前会回退显示最新本地对话记录。可在**设置 → 侧边栏**独立隐藏任一卡片或全部桌面控制项。

### 互动、玩具与待机作息

- **触摸与反应：** 左键点击摸摸头，拖动角色或圆盘移动位置（拖动时会悬空晃脚，靠近屏幕边缘时会贴边探头），也可在右键菜单选择**投喂 Token**。工作时连点 3 下，或待机时 6 秒内连点 5 下会触发傲娇转身。打盹时点一下会咕哝，双击或开始新任务会醒来。点击任意气泡即可戳破。
- **单次动画完整播放：** 点击互动、欢迎、完成奖励、吃 Token 和玩具扑抓都会完整播完一个片段。两个渲染端均在视频结束事件（或 PNG 回退序列播完）后推进状态，并设有 12 秒防卡死兜底。报错、连点傲娇或手动切换动作可优先打断。玩具每次靠近只触发一次扑抓，并带有冷却时间。
- **桌面玩具：** 在侧边栏**动作 → 逗猫玩具**或桌面右键菜单**逗猫玩具**中拿出**羽毛逗猫棒**或**毛线球**。移动鼠标靠近角色引导羽毛，或点击毛线球轻推；选择**收起玩具**或双击桌宠结束玩耍。
- **自动模式：** 安装启用原生插件并重启 Antigravity 后，即使关闭侧边栏，钩子也会保持姿势同步（不依赖 Antigravity 时，桌面端同样支持手动姿势、摸头和玩具；两端均识别绝对路径的 `GEMINI_CHAN_DATA_DIR`）。自动模式下，Gemini-chan 写代码时会支起全息工作台、工作中会滑动悬浮面板，待机时每隔 6–11 秒穿插小动作（包括**休闲时刻**中的**转个圈**和**挥手打招呼**，播完或 5.5 秒后返回待机）。
- **本地作息：** 清晨 06:00、白天 11:00、傍晚 17:00、深夜 22:00。当地时间会影响待机动作和问候语；工作状态和手动固定姿势始终优先。

### 服装与自定义皮肤包

Gemini-chan 内置**星月睡衣**——在侧边栏设置或桌面菜单的**服装**中可切换**自动**（22:00 后自动换上睡衣）、**默认装**与**星月睡衣**。如需添加自定义皮肤包，将文件夹放入 `~/.antigravity-gemini-chan/packs/skins/`（或自定义数据目录下的 `packs/skins/`）并重启即可。在 `pack.json` 中设置 `"characterId": "claude"` 可指定给 Claude-chan 使用；未填该字段的旧皮肤包默认归属 Gemini-chan。

## 动画状态一览

![Gemini-chan 全部 37 种动画状态七列六行总览图](docs/images/states-showcase.png)

*Gemini-chan 全部 37 组动画的代表帧一览。*

| 状态 | 自动模式触发时机 |
| --- | --- |
| `idle` | 待机中，随时准备迎接下一个任务。 |
| `thinking` | 智能体开始思考与规划。 |
| `coding` | 智能体正在编写或修改文件。 |
| `holo_desk` | 写代码期间在全息工作台前敲键盘。 |
| `holo_panels` | 工作期间滑动半空中的悬浮面板。 |
| `reading` | 智能体正在读取文件或浏览目录。 |
| `wrench` | 正在执行终端命令。 |
| `notes` | 思考、阅读、搜索、跑命令或待机时记笔记。 |
| `brainstorm` | 思考过程中灵光一闪。 |
| `dangling` | 被鼠标拎起拖动时悬空晃脚。 |
| `eat_tokens` | 手动投喂 Token，或单轮完成且新增至少 15,000 上下文 Token。 |
| `edge_peek` | 待机探头，靠近屏幕左右边缘时更常触发。 |
| `running` | 追逐羽毛逗猫棒或毛线球。 |
| `done` | 短任务顺利完成。 |
| `error` | 工具报错或本轮提前中止。 |
| `low_quota` | 绑定模型额度低于 20% 且处于清醒待机时，偶尔触发一次提醒。 |
| `petting` | 左键摸摸 Gemini-chan。 |
| `pout_turn` | 工作时快速连点 3 下，或待机时 6 秒内连点 5 下。 |
| `reset_hype` | 此前偏低的模型额度恢复到 90% 及以上。 |
| `searching` | 智能体调用搜索、查找、grep、查询或 MCP 检索工具。 |
| `sweat` | 工具出错后继续干活时的短暂赶工反应，或忙碌时被你戳了一下。 |
| `sleeping` | 面板连续 5 分钟无智能体活动且无互动时打个盹。 |
| `proud` | 单轮成功完成且耗时至少 20 秒。 |
| `spin` | 单轮成功完成且调用了 4 次及以上工具。 |
| `wave` | 新会话开始时挥手打招呼。 |
| `coffee`, `music`, `waiting`, `magic` | 安静休息或对应工作间隙的短姿势。 |
| `morning_stretch` | 清晨待机或睡醒时伸个懒腰。 |
| `noon_wrist_stretch` | 午间偏爱触发的手腕放松动作。 |
| `evening_lamp` | 夜幕降临时点亮月牙灯。 |
| `bedtime_blanket` | 睡前拉起星星毯。 |
| `planet_flick` | 安静休息时拨弄身旁的小行星。 |
| `pet_nuzzle` | 摸头互动时蹭蹭手心。 |
| `head_tilt_wait` | 等待时歪头倾听。 |
| `quota_half` | 绑定额度处于 20%–50%（含）时查看星光瓶。 |

在持续思考、搜索、阅读、写代码或运行终端命令期间，侧边栏和桌宠大约每 5 秒会在相关姿势间轮换；同类别的重复调用会静默保持轮换。自动切换时会先播完当前视频循环再切入新姿势。纯待机下接到工作会立刻响应，若正在播待机小动作则等其播完再切。报错、换装和手动互动可立即切换画面。完成动画播完后，工作轮换重新开始；工具报错后的“赶工”状态会保留 5 秒缓冲期再恢复常规工作。

拿出羽毛逗猫棒时，将鼠标移到 Gemini-chan 附近吸引注意，再凑近或轻甩即可触发扑抓，开启音效时还会响起清脆铃声。

**减少闲聊气泡**默认开启，待机闲聊间隔约 90–150 秒。同一会话内的自动任务与额度播报会自动去重，每条自动气泡至少停留 5 秒才会被下一条自动气泡替换；摸头与玩具反应则仍会即时响应。关闭**自动气泡**可静音全部播报与闲聊。点击任意桌面圆盘可展开或收起详情，点击另一个圆盘可直接切换。

## 隐私与定位边界

本插件仅在本地读取 Antigravity 对话日志，用于计算上下文用量、等效 API 估值和缓存节省；额度查询通过你已登录的 Antigravity CLI 完成。所有计算均留在本地，不会将任何对话内容发送到 GitHub。你也可以在**设置 → 侧边栏**关闭 GitHub 新版本检查。

本项目专注做轻量级 WebM 桌面伴侣——不会接管发消息、不会代开新会话、不会拦截工具审批，也不会打包 3D/Live2D 运行时。如果你想要更重型的迷你控制台，欢迎直接 Fork 这个 MIT 仓库自行扩展。

## 路线图

- **本地语音台词：** 可选预录短语音，支持独立音量、冷却时间与自定义语音包。
- **更多 WebM 动画：** 扩充日常作息、待机、情绪及不同额度档位的专属姿势。

## 自定义台词

在 `~/.antigravity-gemini-chan/`（macOS / Linux）或 `%USERPROFILE%\.antigravity-gemini-chan\`（Windows）下创建 `custom-quotes.json`。若设置了绝对路径的 `GEMINI_CHAN_DATA_DIR`，则放入该目录。`states` 下的每个键对应一个动作 ID，触发对应事件或互动时气泡会从中抽取台词。

```json
{
  "states": {
    "coffee": ["One espresso. Then we ship."],
    "petting": ["Okay, one more headpat."]
  }
}
```

顶层的 `states` 和 `ambient` 用于扩展英文词库；如需添加简体中文、繁體中文或日本語台词，请按相同结构分别写在 `languages.zh`、`languages["zh-TW"]` 或 `languages.ja` 下。侧边栏和桌面端都会自动跳过重复项与空条目。修改后重新打开面板或重启桌面端即可生效。

## 自定义动作状态

1. 将两张透明底 PNG 放入 [`assets/states/`](assets/states/)（建议统一 512 × 512 画布以保持姿势对齐）。如需视频播放，将透明底 VP9 片段命名为 `<action-id>.webm` 放入 `assets/videos/`。
2. 在 [`sidecars/gemini_chan/actions.json`](sidecars/gemini_chan/actions.json) 中添加对象，配置唯一 `id`、菜单名 `label`、分组（`work` / `reaction` / `vibe`）、图标 `icon`、帧间隔毫秒数 `frameMs` 及两张帧文件名 `frames`。将 `bubbleStyle` 设为 `speech`、`thought`、`burst` 或 `love`；添加 `"idleAmbient": true` 可将其加入待机轮换。
3. 在 `custom-quotes.json` 或内置 [`quotes.json`](sidecars/gemini_chan/quotes.json) 中为新 ID 添加台词，并在 [character-registry.mjs](scripts/character-registry.mjs) 中为 Claude-chan 映射对应动画。
4. 从本地副本重新运行安装脚本并重启 Antigravity，即可在右键菜单中选择你的新状态。

## 同系列项目

| 角色 | 适用平台 |
| --- | --- |
| [dsh-pet](https://github.com/OrangeOrcaDraws/dsh-pet) | DeepSeek Harness |
| [GPT-chan](https://github.com/OrangeOrcaDraws/gpt-chan-codex-pet) | Codex Desktop |
| [Gemini-chan](https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet) | Google Antigravity |

角色美术与更新动态请关注 [@OrangeOrcaDraws on X](https://x.com/OrangeOrcaDraws)。

## 许可证

代码采用 [MIT](LICENSE) 许可 © 2026 OrangeOrcaDraws。原创角色立绘与预览图仅供署名 @OrangeOrcaDraws 的非商业用途，详见 [LICENSE](LICENSE)。

角色概念灵感源自 ZipZipPipe 与 LLM-chan 社区（CC BY-NC-SA 4.0）。
