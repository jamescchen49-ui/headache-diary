# AGENTS.md — 頭痛日記（headache-diary）開發常駐鐵律與維護規範

本檔案為 `headache-diary` 公開倉庫的常駐開發規則，所有 AI 代理與後續維護皆須嚴格遵守。

## 1. 語言與回報規範
- 全程使用**繁體中文**溝通、撰寫註解與 Commit 訊息。
- 結案一律以**精簡條列**回報：
  1. **修改檔案**
  2. **異動摘要**（白話說明，避免未解釋的技術術語）
  3. **檢查結果與資料安全確認**（明確註明是否更動 `localStorage` 或備份格式；涉及 Android 原生行為或列印時，誠實區分靜態檢查項目與需手機實機確認項目）

## 2. 防爆額度與單線執行鐵律
- **嚴禁派出任何 Subagent**，全程單線直接執行。
- **免開瀏覽器沙盒截圖驗證**；完成修改後，檢查受影響之 HTML / CSS / JS / JSON / YAML 語法與邏輯無誤即可。
- 採最小必要改動原則（Minimal Diff）：僅修改與當次需求直接相關的區塊，不擅自重寫無關功能；修改前先盤點並清除互相衝突的舊規則，禁止在舊規則上直接疊加補丁。
- 修改程式碼前，先查閱 `docs/MAP.md` 定位 `[SEC-XXX]` 區塊錨點，僅讀取並修改目標區塊以節省 Token。

## 3. Git 流程與資安精簡紅線（最高優先級）
- **同步與推送鐵律**：每次修改與推送前，必先執行 `git fetch origin && git pull`；**嚴禁使用 `git push --force`（含 `--force-with-lease` 等強制覆寫）**。
- **分支與 PR 派工流程**：
  - 若使用者指定依 Issue 編號開發（例如「讀 Issue #N」），必先開立新分支 `fix/issue-N` 或 `feat/issue-N` 提交變更並發起 Pull Request，待輕量 CI（`.github/workflows/ci.yml`）綠燈後由使用者審核合併；合併進 `main` 後再自動觸發 `.github/workflows/build-apk.yml` 編譯簽章 APK（PR 階段不編譯 APK）。
  - 若未指定 Issue 或分支，則維持於使用者明確要求時直接 `git commit` 並 `git push` 至 `main`。
  - Commit 訊息一律使用簡明繁體中文。
- **公開倉庫隱私紅線**：本倉庫為 Public 專案，嚴禁在程式碼、文件或任何 Commit 紀錄中寫入真實姓名、病歷號、醫師／醫院名稱、個人病史或任何醫療紀錄；個人資料欄位預設值必須為空字串，紀錄預設值必須為 `{}`。
- 所有紀錄僅儲存於裝置本機 `localStorage`，嚴禁引入資料上傳、雲端同步或第三方追蹤碼。
- **`.gitignore` 必要排除清單**：禁止提交暫存檔、測試截圖、備份檔、簽章金鑰與編譯產物，`.gitignore` 必須排除以下項目：
  - `node_modules/`
  - `www/`
  - `android/`
  - `*.jks`
  - `*.keystore`
  - `key_base64.txt`
  - `*.apk`
  - `*.aab`

## 4. 架構邊界與資料向下相容
- **前端核心**：根目錄 `index.html` 維持**純原生 HTML / CSS / JS**，嚴守「零框架、免打包、零新增外部 CDN、全相對路徑」原則，離線即可獨立運作（既有白名單資源由 `scripts/check.mjs` 控管，嚴禁新增任何外部 CDN）。
- **允許維護的專案與打包檔案**：
  - `assets/**`
  - `package.json`（Capacitor v8）
  - `capacitor.config.json`
  - `scripts/prepare-android.mjs`
  - `scripts/check.mjs`
  - `.github/workflows/ci.yml`
  - `.github/workflows/build-apk.yml`
  - `.github/ISSUE_TEMPLATE/task.md`
  - 根目錄其餘必要設定檔（如 `AGENTS.md`、`.gitignore`）
- **純增量向下相容（Additive-Only）資料紅線**：
  - **嚴禁更動既有 `localStorage` 鍵名**。
  - **嚴禁破壞 4 時段藥物顆數結構**（`{ name, doses: { morning, afternoon, evening, sleep } }` 與舊格式相容），以及 4 時段疼痛程度、獨立持續時間、本月 4 項統計、伴隨症狀與急性藥物清單等既有核心功能。
  - **嚴禁破壞 `.json` / `.txt` 備份匯出與匯入還原格式**，任何新功能皆須完全相容歷史紀錄與舊版備份檔。
- **極簡實作三鐵律**：
  1. **原生優先**：優先使用瀏覽器原生 HTML 元素與原生 JS API（例如日期輸入優先用 `<input type="date">`），嚴禁為了簡單功能手刻上百行複雜元件或過度抽象。
  2. **最小改動範圍**：只修改與本次任務直接相關的區塊，嚴禁順手重構無關程式碼。
  3. **簡化解法不減防呆**：追求最簡實作，但嚴禁刪減輸入驗證、錯誤處理、資料向下相容與資安檢查。

## 5. 專案專屬驗證與保護清單

### 【預設驗證指令】
```bash
node scripts/check.mjs
```
每次提交或發起 Pull Request 前必先執行上述指令並確認全數通過。

### 【嚴禁刪除或破壞】
以下設定、互動與列印機制皆屬已驗證核心規格，非經使用者明確指示嚴禁刪改：
- **4 時段疼痛與藥物顆數**：維持 `{ name, doses: { morning, afternoon, evening, sleep } }` 結構並向下相容舊格式。
- **單鍵「備份 `.json` 檔案」**：原生 Android 環境採 Capacitor 寫入 `DOCUMENTS/HeadacheDiary/` + `Share.share` 雙重保險；網頁環境自動退回瀏覽器檔案下載。保留「匯入備份檔案還原 (`.json` / `.txt`)」功能。
- **摺疊式純文字備份區**：維持預設收合的純文字備份區塊。
- **PNG 匯出與多月份系統列印**：
  - 維持「1 個月 = 1 頁 A4」，透過 Flexbox 撐滿排版並防止內容撐破分頁，不可寫死固定列高導致留白或溢出；直向自動旋轉時須確保雙邊滿版。
  - `@page` 維持 `size: auto; margin: 3mm;`，**嚴禁使用 `size: A4 landscape`**（避免 Android 系統列印無法正確觸發直向旋轉排版）。
  - **嚴禁使用 `afterprint` 事件**清空多頁列印容器（避免 Android WebView 另存 PDF 或出紙時畫面被提前清空縮回 1 頁）。
- **`scripts/prepare-android.mjs` 之 `AndroidPrint` 原生橋接**：保留 `AndroidPrint` 原生列印橋接註冊與呼叫約定，不可移除或破壞。
- **`capacitor.config.json` 與 `assets/**` 自適應圖標**：固定 `appId: "com.headachediary.app"`，並保護 `assets/` 內三張 `1024x1024` PNG 圖標（`icon-only.png`、`icon-foreground.png`、`icon-background.png`）。
