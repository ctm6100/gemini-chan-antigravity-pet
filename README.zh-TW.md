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
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>繁體中文</strong> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  讓 Gemini-chan 或 Claude-chan 陪伴在你的側邊欄或桌面上。<br />在自動模式下，任務中途切換模型時，還能看到她們擊掌交接工作。
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696"><img src="docs/images/x-demo-54s.webp" width="880" alt="Antigravity 完整示範：側邊欄與桌面上的 Gemini-chan 和 Claude-chan" /></a>
</p>

<p align="center">
  <a href="https://x.com/OrangeOrcaDraws/status/2133926590837092696">在 X 觀看有聲完整示範（54 秒）</a> · <a href="https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet/releases/tag/v2.0.0">下載 v2.0.0</a>
</p>

## 核心亮點

- **原生側邊欄 + 選用桌面懸浮桌寵。** 採用 Antigravity 官方外掛格式（`plugin.json`、`hooks.json` 中的 6 個生命週期掛鉤，以及輔助面板 sidecar），並附帶選用的 Electron 桌面浮窗。關閉**視窗置頂**時，桌寵與兩個圓盤會在 macOS、Windows（Windows PowerShell）與 Linux X11（需安裝 `xprop` 並支援 `_NET_ACTIVE_WINDOW`）上自動跟隨目前作用中的 Antigravity 視窗；Wayland 或不支援焦點偵測的系統則依一般視窗層級顯示。開啟**視窗置頂**即可保持懸浮於其他應用程式上方。升級會保留既有設定。Gemini-chan 為非官方同人專案。
- **雙看板娘，37 種動作。** 在**動作 → 角色**或桌面右鍵選單的**角色**中選擇**自動**即可跟隨目前對話所使用的模型，也可固定讓 Gemini-chan 或 Claude-chan 常駐畫面。兩位角色各自擁有專屬台詞與服裝；Claude-chan 以 14 組核心動畫對應全部 37 種動作。
- **雙人聯動演出。** 任務途中切換模型時會觸發擊掌交接，額度耗盡時會觸發換班，當 Gemini 與 Claude 同時在不同對話中工作時還會觸發同框聯動場景。
- **四套側邊欄配色。** 在**設定 → 側邊欄 → 配色主題**中可選 **Google**（預設）、**原生**、**極光**或**櫻花**，並自動跟隨宿主應用的淺色／深色模式。
- **等效 API 價值估算。** 可獨立於額度圓盤選擇**自動**、**Gemini** 或 **Claude/GPT**，檢視本對話與本輪週期的估算費用及快取節省。點擊週期標籤即可在**每週**與 **5 小時**之間切換。
- **即時模型額度 & 上下文（CTX）雙圓盤。** 零 Token 消耗追蹤原生的 Gemini 與 Claude/GPT 每週及 5 小時額度，並即時顯示目前對話上下文用量（`已用 / 上限` 與快取命中率）。點擊側邊欄任一額度列即可綁定桌面額度圓盤，點擊任一桌面圓盤可展開或收合詳情卡。
- **週額度分段與今日底線。** 在側邊欄**設定 → 一般 → 週額度分段**中可選**按每週使用日**、**自訂格數**或**關閉**。「按每週使用日」預設勾選全部 7 天；依需求勾選使用日後，進度條與桌面每週圓盤會依天數分段，並標示需為後續使用日預留的底線。若重設時間於當地時間早上 6 點及以後，重設當天會計入。與底線相差至少 5 個百分點時會顯示**今日餘**或**超支**。「自訂格數」支援設定 2–20 段。
- **彈性的顯示模式（支援僅顯示圓盤）。** 可獨立開關**顯示桌寵**、**顯示額度圓盤**與**顯示上下文圓盤**，兩個圓盤可在桌面任意拖曳。隱藏角色即可只保留雙圓盤，隱藏圓盤即可只保留桌寵。
- **內建 English、简体中文、繁體中文與日本語。** 可於側邊欄或桌面選單隨時切換語言，涵蓋完整介面、選單、儀表板明細與全部 37 種動作台詞庫。
- **安靜的彩虹微光氣泡 & 輕柔風鈴音效。** 統一深石板色配柔和 Gemini 彩虹邊框的氣泡，僅在關鍵任務與額度節點提醒，不洗版。選用的 Web Audio 音效會在摸頭、工作戳一下與任務完成時播放輕柔的風鈴／馬林巴提示音。
- **互動回饋 & 桌面玩具。** 待機時可摸頭，工作時戳她會有「正在趕工」的即時反應，也能在桌面拿出**羽毛逗貓棒**或**毛線球**互動。隨時固定任意動作，點擊 **↺ 自動** 即可恢復跟隨 Antigravity。
- **零提示詞佔用 & 易於擴充。** 所有掛鉤、額度與上下文追蹤皆在本機完成，不會注入模型提示詞。可透過 `custom-quotes.json` 自訂多語台詞（English、简体中文、繁體中文、日本語），或在 `actions.json` 中擴充新動作。

## 快速安裝

需要支援 sidecar 的 **Antigravity 桌面版**、**Node.js 22.12 以上版本**，以及已登入且位於 `PATH` 中的 **[Antigravity CLI](https://antigravity.google/docs/cli-plugins)（`v1.5.22` 以上，用於 `agy usage` 查詢額度）**。Windows 使用者請使用下方**方式 3（`.\scripts\install.ps1`）**——`agy plugin install` 預設保留 POSIX 的 `./scripts/run-hook.sh` 掛鉤入口，而 Windows 安裝腳本會自動將 `hooks.json` 設定為呼叫 node。

### 1. 透過 CLI 安裝 · macOS 與 Linux

```sh
agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet
```

重新啟動 Antigravity。在對話的 Overview 面板中開啟 **Plugins → Gemini-chan** 即可於側邊欄啟動。若外掛處於停用狀態，執行 `agy plugin enable gemini-chan` 並重新啟動應用程式。

### 2. 請 Antigravity 代理幫你安裝 · macOS 與 Linux

將以下內容複製到 Antigravity 對話中，並在提示時核准終端機指令：

```text
Install Gemini-chan by running agy plugin install https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet, then tell me where to open her panel.
```

### 3. 透過 Release 壓縮檔或本機複製安裝

針對 **v2.0.0**，解壓縮 `gemini-chan-antigravity-pet-v2.0.0.zip`，於包含 `plugin.json` 的資料夾開啟終端機，跳過下方 Git 指令並直接執行對應平台的安裝腳本即可。升級前請先關閉 Antigravity 與桌面桌寵。你的偏好設定、自訂台詞與外觀包都存放在獨立資料夾中，不會遺失。

若想直接從原始碼儲存庫安裝，請先 clone 儲存庫：

```sh
git clone https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet.git
cd gemini-chan-antigravity-pet
```

**macOS 與 Linux**

```sh
chmod +x scripts/run-hook.sh
sh scripts/install.sh
```

**Windows PowerShell**

```powershell
.\scripts\install.ps1
```

若 Windows 執行原則封鎖腳本，可僅針對該次程序暫時放行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

安裝腳本會將原生外掛複製到 `~/.gemini/config/plugins/gemini-chan/`（macOS 與 Linux）或 `%USERPROFILE%\.gemini\config\plugins\gemini-chan\`（Windows）。更新時只要解壓新版 ZIP 或於本機儲存庫拉取最新變更後重新執行安裝腳本，完成後重新啟動 Antigravity。

### 更新提醒

Gemini-chan 會查詢公開的 GitHub Releases API 以檢查是否有新的穩定版本。此唯讀請求不需要任何憑證，本機共用快取會將自動檢查限制為每 24 小時一次。可在**設定 → 側邊欄 → 檢查新版本**關閉自動檢查並隱藏橫幅；點擊**立即檢查**會略過快取（即使關閉自動檢查仍可手動檢查）。

橫幅支援一鍵複製更新指令、開啟發行說明或忽略目前版本（直到更高版本發布）。Windows 使用者請於原儲存庫目錄的 PowerShell 中執行複製的指令。

### 疑難排解

若 Gemini-chan 在 Windows 上靜止不動，可能是系統關閉了**動畫效果**（`prefers-reduced-motion: reduce`）。請在 Gemini-chan 側邊欄開啟**設定 → 一般 → 忽略系統減少動態效果設定**以啟用 WebM 播放。

## 桌面懸浮桌寵（Electron）

缺少 Electron 時，可在側邊欄點擊**複製桌寵安裝指令**，貼到終端機執行以將 Electron 安裝到 `~/.antigravity-gemini-chan/desktop-runtime/`。若為原始碼檢出目錄，請在儲存庫根目錄（需 Node.js 22.12+ 與 npm）執行：

```sh
node scripts/setup-desktop.mjs
```

### 無介面 CLI 與 ACP 宿主（如 `agy` CLI、T3 Code）

不開啟 Antigravity IDE 側邊欄也能執行桌面桌寵——例如在終端機使用 `agy` CLI，或搭配 **T3 Code** 等無頭 ACP 用戶端：

- **掛鉤自動註冊**：`./scripts/install.sh`（或 `node scripts/install.mjs`）會自動將 `gemini-chan` 合併註冊至現有的 T3 Code Antigravity provider `plugins.json`，不重複複製資源（無 `~/.t3` 的機器不受影響）。若需註冊至自訂 ACP 設定目錄，請執行 `node scripts/install.mjs --register-config /path/to/config`。
- **指令列控制**：執行 `node scripts/start-desktop.mjs`（支援 `start | stop | toggle | status`，或 `npm run desktop`）即可在終端機啟停懸浮桌寵，或在右鍵選單開啟**隨 Antigravity 自動啟動**。

### 操作與快速鍵

- 在 Gemini-chan 側邊欄點擊**桌寵**可暫時隱藏或恢復桌面懸浮層。若目前只顯示圓盤，首次點擊會同時顯示 Gemini-chan 與圓盤。
- 側邊欄與桌面選單的**動作**清單僅顯示目前看板娘自己的動畫（Claude-chan 14 個、Gemini-chan 37 個），自動事件仍可複用相關動畫。
- **隨 Antigravity 自動啟動**預設關閉。在**設定 → 桌面顯示**或桌面右鍵選單開啟後，會在對話開始或開啟側邊欄時自動啟動桌寵，並與 Antigravity 程序綁定、隨宿主一同結束。點擊**關閉全部桌面浮窗**會暫停自動啟動，直到下次對話或重新啟動 Antigravity。
- 執行中按 **⌘⇧G**（macOS）或 **Ctrl+Shift+G**（Windows/Linux）可快速切換顯示／隱藏，也可透過系統匣選單隱藏、顯示或結束。
- 從側邊欄啟動的桌面桌寵會在 Antigravity 關閉時自動結束。本機開發時可在 `desktop/` 執行 `npm install`；若缺少 Electron 執行檔，執行 `node node_modules/electron/install.js`，再以 `npm start` 啟動。
- 桌寵與兩個圓盤的位置各自儲存在共用執行目錄下的 `unified-config.json`。Linux 環境建議使用支援合成器與系統匣的 X11 工作階段或 XWayland。

### 顯示模式與雙圓盤

- 開啟**設定 → 桌面顯示**或桌面右鍵選單，可自由組合開關**顯示桌寵**、**顯示額度圓盤**與**顯示上下文圓盤**（包含僅顯示圓盤或僅使用側邊欄模式）。開啟任一桌面項目會自動啟動 Electron，全部關閉則自動結束。
- 每個桌面浮窗右鍵選單第一項僅隱藏該元素本身。**隱藏貓娘**或**隱藏 Claude-chan**會保留所有已啟用的圓盤（包含設為**點擊顯示**的圓盤）。若要徹底結束 Electron，請使用任一右鍵選單底部的**關閉全部桌面浮窗**或系統匣選單。側邊欄與桌面端透過 `unified-config.json` 共用設定。
- 兩個圓盤初始停靠在 Gemini-chan 身旁並跟隨移動，拖曳後即可自由放置於桌面任意處。於右鍵或系統匣選單選擇**恢復桌面預設位置**即可復位並重新停靠。**設定 → 版面位置**可將氣泡與停靠圓盤移到另一側。於側邊欄點擊狀態下拉選單可固定任意姿勢，隨時點 **↺ 自動** 恢復跟隨 Antigravity。
- 將任一圓盤設為**點擊顯示**後，摸頭即可切換顯示。關閉桌寵時，已啟用的圓盤仍保持可見。預設的**螢幕邊緣留白**為 0，Gemini-chan 可移動到畫面左右邊緣；調高**螢幕邊緣留白**可在左右兩側增加留白（隨桌寵尺寸縮放）。**在 Dock／工作列顯示圖示**可控制應用程式圖示顯示。

### 側邊欄讀數說明

| 指標 | 涵蓋範圍 |
| --- | --- |
| **本對話** | 「自動」彙總本對話所有已記錄呼叫；在 API 卡片選擇 Gemini 或 Claude/GPT 可同時篩選兩列數據與明細。 |
| **本輪週期** | 彙總所選模型組在本機各對話中的呼叫（「自動」跟隨目前模型）。週期預設顯示**每週**並記住你上次的選擇（包含 **5 小時**）。 |
| **快取命中 / 快取節省** | 左側顯示快取命中的輸入 Token 數；右側估算這批讀取若按一般輸入單價計費原本會多花多少費用。 |
| **上下文** | 目前作用中的上下文視窗，其中的快取命中率對應最近一次呼叫。 |

金額估算採用[公開文字 API 費率](scripts/api-value.mjs)與本機用量紀錄，可能與實際帳單或訂閱餘額有所差異。未匹配到單價的呼叫仍計入 Token 並標記。不包含快取儲存費；Claude 快取寫入以 5 分鐘費率計算。

**模型額度**預設跟隨目前模型。點擊組名可預覽另一組模型，或在**設定 → 側邊欄 → 顯示全部模型額度**中全部展開。點擊每週或 5 小時**進度條**即可綁定桌面圓盤；切換 API 週期或預覽其他組別不會更動已綁定的圓盤。

### 即時模型額度 & 上下文（CTX）

標準尺寸下兩個圓盤直徑皆為 52 CSS 像素，上方顯示主讀數，下方顯示簡短在地化標籤。開啟一個圓盤的詳情卡時會自動關閉另一個。

- **額度圓盤：** 點擊側邊欄**模型額度**卡片中的任一每週或 5 小時項目（或在桌面選單的**額度圓盤**選擇組別與週期）即可綁定桌面圓盤。Sidecar 透過已登入 Antigravity CLI 的 `agy usage --json` 讀取額度（不支援 `usage` 子指令的舊版 CLI 會自動回退為 `agy -p /usage --output-format json`）。點擊圓盤可開啟額度卡並重新整理；亦會在啟動時、每輪對話結束時、手動重整時以及每 15 分鐘自動更新。若更新失敗，上次成功取得的讀數最多保留顯示 20 分鐘。Sidecar 會優先檢查[預設 CLI 安裝位置](https://antigravity.google/docs/cli/tutorial/)，其次檢查 `PATH` 中的絕對路徑目錄，最後在 Windows 上回退檢查 `%USERPROFILE%\.gemini\bin\agy.exe`。
- **上下文（CTX）圓盤：** 側邊欄**上下文**卡片顯示目前模型、分類占比、快取命中率與容量，並提供桌面圓盤開關。可在**設定**中選擇以**百分比**或 **Token 數**作為主讀數。詳情卡與提示框會顯示 Token 數與上限、百分比、快取命中率及四種顏色分類。CTX 於本機追蹤作用中的側邊欄對話（包含空對話 `0 / 512k`），於側邊欄回報前會回退顯示最新本機對話紀錄。可在**設定 → 側邊欄**獨立隱藏任一卡片或全部桌面控制項。

### 互動、玩具與待機作息

- **觸碰與反應：** 左鍵點擊摸摸頭，拖曳角色或圓盤移動位置（拖曳時會懸空晃腳，靠近螢幕邊緣時會貼邊探頭），也可於右鍵選單選擇**投餵 Token**。工作時連點 3 下，或待機時 6 秒內連點 5 下會觸發傲嬌轉身。打盹時點一下會咕噥，雙擊或開始新任務就會醒來。點擊任意氣泡即可戳破。
- **單次動畫完整播放：** 點擊互動、歡迎、完成獎勵、吃 Token 與玩具撲抓都會完整播放一個片段。兩個渲染端皆於影片結束事件（或 PNG 回退序列播畢）後推進狀態，並設有 12 秒防卡死逾時保護。錯誤、連點傲嬌或手動切換動作可優先中斷。玩具每次靠近僅觸發一次撲抓，並具冷卻時間。
- **桌面玩具：** 於側邊欄**動作 → 逗貓玩具**或桌面右鍵選單**逗貓玩具**拿出**羽毛逗貓棒**或**毛線球**。移動游標靠近角色引導羽毛，或點擊毛線球輕推；選擇**收起玩具**或雙擊桌寵即可結束。
- **自動模式：** 安裝啟用原生外掛並重新啟動 Antigravity 後，即使關閉側邊欄，掛鉤仍會保持姿勢同步（未開 Antigravity 時，桌面端仍支援手動姿勢、摸頭與玩具；兩端皆支援絕對路徑的 `GEMINI_CHAN_DATA_DIR`）。自動模式下，Gemini-chan 寫程式時會拿出全息工作台、工作中會滑動懸浮面板，待機時每隔 6–11 秒穿插小動作（含**休閒時刻**中的**轉個圈**與**揮手打招呼**，播畢或 5.5 秒後回到待機）。
- **本機作息：** 清晨 06:00、白天 11:00、傍晚 17:00、深夜 22:00。當地時間會影響待機動作與問候語；工作狀態與手動固定姿勢維持優先。

### 服裝與自訂外觀包

Gemini-chan 內建**星月睡衣**——於側邊欄設定或桌面選單的**服裝**中可切換**自動**（22:00 後自動換上睡衣）、**預設服裝**與**星月睡衣**。若要加入自訂外觀包，請將資料夾放入 `~/.antigravity-gemini-chan/packs/skins/`（或自訂資料目錄下的 `packs/skins/`）並重新啟動。在 `pack.json` 中設定 `"characterId": "claude"` 即可指定給 Claude-chan 使用；未填寫此欄位的舊外觀包預設屬於 Gemini-chan。

## 動畫狀態一覽

![Gemini-chan 全部 37 種動畫狀態七欄六列總覽圖](docs/images/states-showcase.png)

*Gemini-chan 全部 37 組動畫的代表影格一覽。*

| 狀態 | 自動模式觸發時機 |
| --- | --- |
| `idle` | 待機中，準備迎接下一個任務。 |
| `thinking` | 代理開始思考與規劃。 |
| `coding` | 代理正在撰寫或修改檔案。 |
| `holo_desk` | 寫程式期間在全息工作台前打字。 |
| `holo_panels` | 工作期間滑動半空中的懸浮面板。 |
| `reading` | 代理正在讀取檔案或瀏覽目錄。 |
| `wrench` | 正在執行終端機指令。 |
| `notes` | 思考、閱讀、搜尋、執行指令或待機時記筆記。 |
| `brainstorm` | 思考過程中靈光一閃。 |
| `dangling` | 被滑鼠拖曳時懸空晃腳。 |
| `eat_tokens` | 手動投餵 Token，或單輪完成且新增至少 15,000 上下文 Token。 |
| `edge_peek` | 待機探頭，靠近螢幕左右邊緣時更常觸發。 |
| `running` | 追逐羽毛逗貓棒或毛線球。 |
| `done` | 短任務順利完成。 |
| `error` | 工具報錯或本輪提前中止。 |
| `low_quota` | 綁定模型額度低於 20% 且清醒待機時，偶爾觸發一次提醒。 |
| `petting` | 左鍵摸摸 Gemini-chan。 |
| `pout_turn` | 工作時快速連點 3 下，或待機時 6 秒內連點 5 下。 |
| `reset_hype` | 先前偏低的模型額度恢復到 90% 以上。 |
| `searching` | 代理呼叫搜尋、尋找、grep、查詢或 MCP 檢索工具。 |
| `sweat` | 工具出錯後繼續趕工的短暫反應，或忙碌時被你戳了一下。 |
| `sleeping` | 面板連續 5 分鐘無代理活動且無互動時打個盹。 |
| `proud` | 單輪成功完成且耗時至少 20 秒。 |
| `spin` | 單輪成功完成且呼叫了 4 次以上工具。 |
| `wave` | 新對話開始時揮手打招呼。 |
| `coffee`, `music`, `waiting`, `magic` | 安靜休息或對應工作間隙的短姿勢。 |
| `morning_stretch` | 清晨待機或醒來時伸懶腰。 |
| `noon_wrist_stretch` | 午間偏好觸發的手腕伸展動作。 |
| `evening_lamp` | 傍晚來臨時點亮月牙燈。 |
| `bedtime_blanket` | 睡前拉起星星毯。 |
| `planet_flick` | 安靜休息時輕撥身旁小行星。 |
| `pet_nuzzle` | 摸頭互動時蹭蹭手心。 |
| `head_tilt_wait` | 等待時歪頭傾聽。 |
| `quota_half` | 綁定額度介於 20%–50%（含）時查看星光瓶。 |

在持續思考、搜尋、閱讀、寫程式或執行終端機指令期間，側邊欄與桌寵約每 5 秒會於相關姿勢間輪換；同類別的重複呼叫會靜默維持輪換。自動切換時會先播畢目前影片循環再切換至新姿勢。純待機下接到工作會立即反應，若正在播待機小動作則待其播畢再切換。錯誤、換裝與手動互動可立即切換畫面。完成動畫播畢後，工作輪換重新起算；工具錯誤後的「趕工」狀態保有 5 秒緩衝期再恢復一般工作。

拿出羽毛逗貓棒時，將游標移近 Gemini-chan 吸引注意，再湊近或輕甩即可觸發撲抓，開啟音效時還會響起清脆鈴聲。

**減少閒聊氣泡**預設開啟，待機閒聊間隔約 90–150 秒。同一對話內的自動任務與額度播報會自動去重，每則自動氣泡至少停留 5 秒才會被下一則自動氣泡取代；摸頭與玩具反應仍會即時回應。關閉**自動氣泡**可靜音全部播報與閒聊。點擊任一桌面圓盤可展開或收合詳情，點擊另一個圓盤可直接切換。

## 隱私與定位邊界

本外掛僅於本機讀取 Antigravity 對話日誌，用於計算上下文用量、等效 API 估值與快取節省；額度查詢透過你已登入的 Antigravity CLI 完成。所有計算皆留在本機，不會將任何對話內容傳送至 GitHub。你也可以在**設定 → 側邊欄**關閉 GitHub 新版本檢查。

本專案專注於成為輕量級 WebM 桌面伴侶——不會接管發送訊息、不會代開新對話、不會攔截工具核准，也不會打包 3D／Live2D 執行環境。若需要更重型的迷你控制台，歡迎直接 Fork 此 MIT 儲存庫自行擴充。

## 路線圖

- **本機語音台詞：** 選用預錄短語音，支援獨立音量、冷卻時間與自訂語音包。
- **更多 WebM 動畫：** 擴充日常作息、待機、情緒與各額度區間的專屬姿勢。

## 自訂台詞

於 `~/.antigravity-gemini-chan/`（macOS／Linux）或 `%USERPROFILE%\.antigravity-gemini-chan\`（Windows）建立 `custom-quotes.json`。若已設定絕對路徑的 `GEMINI_CHAN_DATA_DIR`，請放入該資料夾。`states` 下的每個鍵皆對應一個動作 ID，事件或互動觸發時氣泡會從中抽取台詞。

```json
{
  "states": {
    "coffee": ["One espresso. Then we ship."],
    "petting": ["Okay, one more headpat."]
  }
}
```

頂層的 `states` 與 `ambient` 會擴充英文詞庫；若要新增简体中文、繁體中文或日本語台詞，請以相同結構分別寫入 `languages.zh`、`languages["zh-TW"]` 或 `languages.ja`。兩端皆會自動略過重複與空白項目。修改後重新開啟面板或重新啟動桌面端即可載入。

## 自訂動作狀態

1. 將兩張透明底 PNG 放入 [`assets/states/`](assets/states/)（建議統一 512 × 512 畫布以保持姿勢對齊）。如需影片播放，將透明底 VP9 片段命名為 `<action-id>.webm` 放入 `assets/videos/`。
2. 於 [`sidecars/gemini_chan/actions.json`](sidecars/gemini_chan/actions.json) 新增物件，設定唯一 `id`、選單名稱 `label`、群組（`work`／`reaction`／`vibe`）、圖示 `icon`、影格間隔毫秒數 `frameMs` 與兩張影格檔名 `frames`。將 `bubbleStyle` 設為 `speech`、`thought`、`burst` 或 `love`；加上 `"idleAmbient": true` 可加入待機輪換。
3. 於 `custom-quotes.json` 或內建 [`quotes.json`](sidecars/gemini_chan/quotes.json) 為新 ID 加入台詞，並在 [character-registry.mjs](scripts/character-registry.mjs) 為 Claude-chan 對應動畫。
4. 從本機副本重新執行安裝腳本並重新啟動 Antigravity，即可在右鍵選單中選擇新狀態。

## 同系列專案

| 角色 | 適用平台 |
| --- | --- |
| [dsh-pet](https://github.com/OrangeOrcaDraws/dsh-pet) | DeepSeek Harness |
| [GPT-chan](https://github.com/OrangeOrcaDraws/gpt-chan-codex-pet) | Codex Desktop |
| [Gemini-chan](https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet) | Google Antigravity |

角色美術與最新動態請追蹤 [@OrangeOrcaDraws on X](https://x.com/OrangeOrcaDraws)。

## 授權條款

程式碼採用 [MIT](LICENSE) 授權 © 2026 OrangeOrcaDraws。原創角色立繪與預覽圖可供署名 @OrangeOrcaDraws 之非商業用途使用，詳見 [LICENSE](LICENSE)。

角色概念靈感源自 ZipZipPipe 與 LLM-chan 社群（CC BY-NC-SA 4.0）。
