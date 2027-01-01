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

## 3. Git 流程與資安精簡紅線（最高優先級）
- **同步與推送鐵律**：每次修改與推送前，必先執行 `git fetch origin && git pull`；**嚴禁使用 `git push --force`（含 `--force-with-lease` 等強制覆寫）**。
- 僅於使用者明確要求時執行 `git commit` 與 `git push` 至 `main`，Commit 訊息一律使用簡明繁體中文。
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
- **前端核心**：根目錄 `index.html` 維持**純原生 HTML / CSS / JS**，嚴守「零框架、免打包、零外部 CDN、全相對路徑」原則，離線即可獨立運作。
- **允許維護的專案與打包檔案**：
  - `assets/**`
  - `package.json`（Capacitor v8）
  - `capacitor.config.json`
  - `scripts/prepare-android.mjs`
  - `.github/workflows/build-apk.yml`
  - 根目錄其餘必要設定檔（如 `AGENTS.md`、`.gitignore`）
- **資料結構向下相容紅線**：
  - **嚴禁更動既有 `localStorage` 鍵名**。
  - **嚴禁破壞 4 時段藥物顆數結構**，以及 4 時段疼痛程度、獨立持續時間、本月 4 項統計、伴隨症狀與急性藥物清單等既有核心功能。
  - **嚴禁破壞 `.json` / `.txt` 備份匯出與匯入還原格式**，任何新功能皆須完全相容歷史紀錄與舊版備份檔。

## 5. 專屬保護清單
以下設定、互動與列印機制皆屬已驗證核心規格，非經使用者明確指示嚴禁刪改：

### 5.1 Android 識別與圖標
- 固定 `capacitor.config.json` 中的 `appId: "com.headachediary.app"`，不可任意變更。
- 保護 `assets/` 內三張 `1024x1024` PNG 圖標：`icon-only.png`、`icon-foreground.png`、`icon-background.png`。

### 5.2 備份與還原介面
- 備份主按鈕維持單一「**備份 .json 檔案**」：
  - 原生 Android 環境：寫入 `DOCUMENTS/HeadacheDiary/` 並呼叫 `Share.share`。
  - 網頁環境：自動退回瀏覽器檔案下載。
- 保留「**匯入備份檔案還原 (.json / .txt)**」功能。
- 保留預設收合的**純文字備份區塊**。

### 5.3 列印防雷規範
- **`@page` 設定**：維持 `size: auto; margin: 3mm;`，**嚴禁寫死 `landscape`**（避免 Android 系統列印無法正確觸發直向旋轉排版）。
- **單月單頁滿版**：維持「1 個月 = 1 頁 A4」，透過 Flexbox 撐滿排版並防止內容撐破分頁，不可寫死固定列高導致留白或溢出；直向自動旋轉時須確保雙邊滿版。
- **多頁列印保護**：**嚴禁使用 `afterprint` 事件清空多頁列印容器**（避免 Android 列印預覽或出紙時畫面被提前清空）。
- **原生列印橋接**：保留 `AndroidPrint` 原生橋接介面，不可移除或破壞其呼叫約定。
