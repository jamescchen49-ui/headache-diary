# 頭痛日記（headache-diary）程式碼結構地圖

修改前先依本表鎖定目標 `[SEC-XXX]` 錨點，僅讀取並修改對應區塊以節省 Token。

## `index.html` 區塊錨點索引

| 錨點 | 負責功能 |
| --- | --- |
| `[SEC-STYLE]` | 基礎樣式、防水平捲動與紙本表格樣式（`.paper-sheet` A4 橫式 1420×990） |
| `[SEC-PRINT]` | `@media print` 專屬列印樣式（`@page { size: auto; margin: 3mm; }`、單月單頁滿版、直向自動旋轉 90°） |
| `[SEC-UI]` | 主畫面 HTML（頂部導覽、每日填寫分頁、紙本預覽分頁、`#print-multi-container` 與各 Modal） |
| `[SEC-STATE]` | 常數定義、狀態管理、舊版 v1～v3 與 4 時段藥物資料正規化、`localStorage` 讀寫 |
| `[SEC-FORM]` | 本月 4 項統計計算、7 欄月曆、單日填寫表單（4 時段疼痛／持續時間／症狀／急性藥物）與快選彈窗 |
| `[SEC-CHART]` | 紙本 1～31 日完整報表與回診用藥明細預覽表格渲染 |
| `[SEC-ANDROID-PRINT]` | 多月份列印選擇、多頁列印容器、雙重 `requestAnimationFrame` + `window.AndroidPrint.print` 呼叫、PNG 匯出 |
| `[SEC-BACKUP]` | `.json` 檔案備份（Capacitor 寫檔 + Share / 瀏覽器下載）與 `.json` / `.txt` 匯入還原 |
| `[SEC-INIT]` | 月份與日期切換、`renderAll()`、事件綁定與啟動初始化 |

## 核心腳本與建置橋接

- `scripts/prepare-android.mjs`：複製 `index.html` 與圖標至 `www/`、更新 `build.gradle` 版本號與 `strings.xml` 應用名稱，並修補 `MainActivity.java` 註冊 `addJavascriptInterface(..., "AndroidPrint")` 原生列印橋接。
- `scripts/check.mjs`：輕量門禁檢查，驗證 `index.html` 內嵌 `<script>` 語法、外部 CDN 白名單基線（嚴禁新增外部 CDN）、列印防雷（保留 `@page { size: auto; }`、禁 `size: A4 landscape` 與 `afterprint`）、`AndroidPrint` 橋接存在與 Git 追蹤檔資安紅線。

## 既有 `localStorage` 鍵名（嚴禁更動）

- `headache_diary_profile_v1`（`STORAGE_PROFILE_KEY`）：個人基本資料（預設皆為空字串）
- `headache_diary_records_v1`（`STORAGE_RECORDS_KEY`）：每日頭痛與 4 時段用藥紀錄（預設為 `{}`）

## 預設驗收指令

```bash
node scripts/check.mjs
```
