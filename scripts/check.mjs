import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 既有外部資源白名單（保留現況不改動 index.html，但嚴禁新增任何其他外部 CDN）
const ALLOWED_EXTERNAL_URLS = new Set([
  'https://cdn.tailwindcss.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
]);

const errors = [];

function pass(title, detail = '') {
  console.log(`✅ [通過] ${title}${detail ? `：${detail}` : ''}`);
}

function fail(title, reason) {
  console.error(`❌ [失敗] ${title}：${reason}`);
  errors.push(`${title}：${reason}`);
}

function getLineNumber(text, index) {
  return text.slice(0, index).split('\n').length;
}

// 1. 語法檢查：解析 index.html 內所有內嵌 <script> 區塊，確認無 JS 語法錯誤
function checkIndexScriptSyntax(html) {
  const title = 'index.html 腳本語法檢查';
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let inlineCount = 0;
  let hasSyntaxError = false;

  while ((match = scriptRegex.exec(html)) !== null) {
    const attrs = match[1] || '';
    const code = match[2] || '';

    // 略過引入外部檔案的 <script src=...>
    if (/\bsrc\s*=/i.test(attrs)) {
      continue;
    }

    // 略過非 JavaScript 的 script 區塊（例如 application/json）
    const typeMatch = attrs.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const scriptType = (typeMatch?.[1] || typeMatch?.[2] || typeMatch?.[3] || '').trim().toLowerCase();
    if (
      scriptType &&
      scriptType !== 'text/javascript' &&
      scriptType !== 'application/javascript' &&
      scriptType !== 'module'
    ) {
      continue;
    }

    inlineCount += 1;
    const startLine = getLineNumber(html, match.index);
    try {
      new vm.Script(code, {
        filename: `index.html (script #${inlineCount}, 起始於第 ${startLine} 行)`,
      });
    } catch (err) {
      hasSyntaxError = true;
      fail(
        title,
        `第 ${inlineCount} 個 <script> 區塊（起始於 index.html 第 ${startLine} 行）存在 JavaScript 語法錯誤：${err.message}`
      );
    }
  }

  if (inlineCount === 0) {
    fail(title, '在 index.html 中找不到任何可檢查的內嵌 <script> 區塊');
    return;
  }

  if (!hasSyntaxError) {
    pass(title, `共檢查 ${inlineCount} 個內嵌 <script> 區塊，皆無語法錯誤`);
  }
}

// 2. 外部 CDN 檢查：允許既有白名單資源，禁止新增任何外部 http:// 或 https:// 的 <script src> 或 <link href>
function checkExternalCdn(html) {
  const title = '外部 CDN 管控檢查';
  // 移除 HTML 註解後再掃描，避免註解文字造成誤判
  const uncommentedHtml = html.replace(/<!--[\s\S]*?-->/g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );

  const tagRegex = /<(script|link)\b([^>]*)>/gi;
  const unexpectedUrls = [];
  let whitelistedCount = 0;
  let match;

  while ((match = tagRegex.exec(uncommentedHtml)) !== null) {
    const tagName = match[1].toLowerCase();
    const attrs = match[2] || '';
    const attrName = tagName === 'script' ? 'src' : 'href';
    const attrRegex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    const attrMatch = attrs.match(attrRegex);
    if (!attrMatch) {
      continue;
    }

    const url = (attrMatch[1] || attrMatch[2] || attrMatch[3] || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      continue;
    }

    if (ALLOWED_EXTERNAL_URLS.has(url)) {
      whitelistedCount += 1;
    } else {
      const line = getLineNumber(uncommentedHtml, match.index);
      unexpectedUrls.push(`第 ${line} 行 <${tagName} ${attrName}="${url}">`);
    }
  }

  if (unexpectedUrls.length > 0) {
    fail(
      title,
      `偵測到未授權的新增外部 CDN 連結，請改為本地離線實作：\n  - ${unexpectedUrls.join('\n  - ')}`
    );
  } else {
    pass(
      title,
      `無新增外部 CDN（僅保留 ${whitelistedCount} 處既有白名單資源）`
    );
  }
}

// 3. Android WebView 多頁列印防雷檢查：禁 size: A4 landscape、禁 afterprint、確保保留 size: auto
function checkPrintGuards(html) {
  const title = 'Android WebView 多頁列印防雷檢查';
  const issues = [];

  if (/size\s*:\s*A4\s+landscape/i.test(html)) {
    issues.push('偵測到禁止使用的 "size: A4 landscape"，會破壞 Android 系統列印自動旋轉排版');
  }

  if (/\bafterprint\b/i.test(html)) {
    issues.push('偵測到禁止使用的 "afterprint"，會導致 Android WebView 另存 PDF 時容器被提前清空而縮回 1 頁');
  }

  if (!/@page\s*\{[\s\S]*?size\s*:\s*auto\s*;/i.test(html)) {
    issues.push('未在 @page 規則中偵測到 "size: auto;"，請確保保留單月單頁滿版列印設定');
  }

  if (issues.length > 0) {
    fail(title, issues.join('；'));
  } else {
    pass(title, '已保留 @page { size: auto; }，未偵測到 size: A4 landscape 或 afterprint');
  }
}

// 4. 原生列印橋接檢查：確認 scripts/prepare-android.mjs 存在且包含 AndroidPrint 橋接註冊
function checkAndroidPrintBridge() {
  const title = '原生列印橋接檢查';
  const prepareScriptPath = path.join(rootDir, 'scripts', 'prepare-android.mjs');

  if (!fs.existsSync(prepareScriptPath)) {
    fail(title, '找不到 scripts/prepare-android.mjs');
    return;
  }

  const content = fs.readFileSync(prepareScriptPath, 'utf8');
  const hasBridgeRegistration =
    /addJavascriptInterface\s*\([\s\S]*?["']AndroidPrint["']\s*\)/.test(content);

  if (!hasBridgeRegistration) {
    fail(title, 'scripts/prepare-android.mjs 中缺少 addJavascriptInterface(..., "AndroidPrint") 原生列印橋接註冊');
  } else {
    pass(title, 'scripts/prepare-android.mjs 存在且已正確註冊 AndroidPrint 原生橋接');
  }
}

// 5. 資安與建置產物檢查：透過 git ls-files 確認未誤追蹤敏感或編譯產物檔案
function checkTrackedFilesSecurity() {
  const title = '資安與建置產物檢查';
  let output = '';

  try {
    output = execFileSync('git', ['ls-files'], {
      cwd: rootDir,
      encoding: 'utf8',
    });
  } catch (err) {
    fail(title, `無法執行 git ls-files 進行追蹤檔案檢查：${err.message}`);
    return;
  }

  const trackedFiles = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const forbiddenMatchers = [
    { label: 'node_modules/', test: (f) => /(^|\/)node_modules\//.test(f) },
    { label: 'www/', test: (f) => /(^|\/)www\//.test(f) },
    { label: 'android/', test: (f) => /(^|\/)android\//.test(f) },
    { label: '*.jks', test: (f) => /\.jks$/i.test(f) },
    { label: '*.keystore', test: (f) => /\.keystore$/i.test(f) },
    { label: 'key_base64.txt', test: (f) => /(^|\/)key_base64\.txt$/i.test(f) },
    { label: '*.apk', test: (f) => /\.apk$/i.test(f) },
    { label: '*.aab', test: (f) => /\.aab$/i.test(f) },
  ];

  const violations = [];
  for (const file of trackedFiles) {
    const matchedRule = forbiddenMatchers.find((rule) => rule.test(file));
    if (matchedRule) {
      violations.push(`${file}（命中禁止規則：${matchedRule.label}）`);
    }
  }

  if (violations.length > 0) {
    fail(
      title,
      `偵測到不應追蹤的敏感金鑰或建置產物檔案：\n  - ${violations.join('\n  - ')}`
    );
  } else {
    pass(title, `已掃描 ${trackedFiles.length} 個 Git 追蹤檔案，未發現禁入目錄、金鑰或編譯產物`);
  }
}

function main() {
  console.log('=== 頭痛日記（headache-diary）輕量自動門禁檢查 ===');

  const indexPath = path.join(rootDir, 'index.html');
  if (!fs.existsSync(indexPath)) {
    fail('核心檔案檢查', '找不到根目錄 index.html');
  } else {
    const html = fs.readFileSync(indexPath, 'utf8');
    checkIndexScriptSyntax(html);
    checkExternalCdn(html);
    checkPrintGuards(html);
  }

  checkAndroidPrintBridge();
  checkTrackedFilesSecurity();

  console.log('==================================================');
  if (errors.length > 0) {
    console.error(`⛔ 檢查未通過，共發現 ${errors.length} 項錯誤。`);
    process.exit(1);
  }

  console.log('🎉 所有輕量門禁檢查全數通過！');
}

main();
