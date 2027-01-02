import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const MAX_DIFF_CHARS = 25000;
const REQUEST_TIMEOUT_MS = 60000;
const COMMENT_MARKER = '<!-- gemini-ai-review -->';
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * 讀取本次 PR 與 origin/main 的差異，超過上限時自動截斷並註明
 */
function getPrDiff() {
  const rawDiff = execFileSync('git', ['diff', 'origin/main...HEAD'], {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });

  if (!rawDiff || !rawDiff.trim()) {
    return { diff: '', truncated: false, originalLength: 0 };
  }

  if (rawDiff.length > MAX_DIFF_CHARS) {
    const truncatedDiff =
      rawDiff.slice(0, MAX_DIFF_CHARS) +
      `\n\n...（差異內容共 ${rawDiff.length} 字元，已超過 ${MAX_DIFF_CHARS} 字元上限並自動截斷）`;
    return { diff: truncatedDiff, truncated: true, originalLength: rawDiff.length };
  }

  return { diff: rawDiff, truncated: false, originalLength: rawDiff.length };
}

/**
 * 組裝交給 Gemini 的審碼提示詞
 */
function buildPrompt(agentsMd, diffText) {
  return [
    '你是 `headache-diary`（頭痛日記）專案的程式碼審查專家，請嚴格對照以下 `AGENTS.md` 開發規範審查本次 Pull Request 的 `git diff`。',
    '請全程使用「繁體中文」並以「精簡條列」格式輸出，務必包含以下三個區塊（不可遺漏）：',
    '',
    '### ① 是否違反 `AGENTS.md` 紅線',
    '請逐項檢查並指出是否有違規（無違規請簡短說明「無違反」）：',
    '- 既有外部標籤白名單基線（禁增新外部 CDN）',
    '- `localStorage` 鍵名與 `.json` / `.txt` 備份格式之純增量向下相容（含 4 時段藥物顆數結構）',
    '- Android WebView 多頁列印防雷（禁止使用 `afterprint` 清空、`@page` 維持 `size: auto` 且禁 `size: A4 landscape`、保留 `AndroidPrint` 原生橋接）',
    '- 極簡實作三鐵律（原生優先、最小改動範圍、簡化解法不減防呆）',
    '- 公開倉庫隱私與資安紅線（禁真實姓名、病歷號、醫師／醫院名稱、金鑰、編譯產物或外傳追蹤碼）',
    '',
    '### ② 潛在 Bug 或相容性風險',
    '- 指出具體的邏輯錯誤、邊界條件遺漏、舊資料相容性風險或 Android WebView / 瀏覽器差異；若未發現明顯風險請註明。',
    '',
    '### ③ 審查結論',
    '- 明確給出「**建議合併**」或「**建議修正**」，並用 1–2 句白話總結原因。',
    '',
    '---',
    '【AGENTS.md 規範全文】',
    agentsMd,
    '',
    '---',
    '【本次 PR 差異（git diff origin/main...HEAD）】',
    '```diff',
    diffText,
    '```',
  ].join('\n');
}

/**
 * 呼叫 Gemini 2.5 Flash 產生審查意見（以 Header 傳遞金鑰，絕不印出金鑰）
 */
async function callGeminiReview(apiKey, prompt) {
  const response = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Gemini API 回傳異常狀態碼：HTTP ${response.status}`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  const reviewText = Array.isArray(parts)
    ? parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim()
    : '';

  if (!reviewText) {
    throw new Error('Gemini API 回應中未包含有效的審查文字內容');
  }

  return reviewText;
}

/**
 * 建立 GitHub REST API 共用請求標頭
 */
function buildGitHubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'headache-diary-ai-review',
  };
}

/**
 * 尋找 PR 中是否已存在帶有隱藏標記的 AI 審碼留言
 */
async function findExistingComment(repo, prNumber, token) {
  const headers = buildGitHubHeaders(token);

  for (let page = 1; page <= 5; page += 1) {
    const url = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=100&page=${page}`;
    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`讀取 PR 留言列表失敗：HTTP ${response.status}`);
    }

    const comments = await response.json();
    if (!Array.isArray(comments) || comments.length === 0) {
      return null;
    }

    const matched = comments.find(
      (comment) => typeof comment?.body === 'string' && comment.body.includes(COMMENT_MARKER)
    );
    if (matched) {
      return matched;
    }

    if (comments.length < 100) {
      return null;
    }
  }

  return null;
}

/**
 * 發表或更新 PR 審碼留言（若已有同標記留言則直接更新，避免洗版）
 */
async function upsertPrComment(repo, prNumber, token, body) {
  const headers = buildGitHubHeaders(token);
  const existing = await findExistingComment(repo, prNumber, token);

  if (existing?.id) {
    const updateUrl = `https://api.github.com/repos/${repo}/issues/comments/${existing.id}`;
    const response = await fetch(updateUrl, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ body }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`更新既有 PR 審查留言失敗：HTTP ${response.status}`);
    }
    console.log(`✅ 已更新 PR #${prNumber} 既有的 Gemini AI 審碼留言。`);
    return;
  }

  const createUrl = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments`;
  const response = await fetch(createUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`建立 PR 審查留言失敗：HTTP ${response.status}`);
  }
  console.log(`✅ 已於 PR #${prNumber} 發表 Gemini AI 審碼留言。`);
}

async function main() {
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!geminiApiKey) {
    console.warn('⚠️ 未設定 GEMINI_API_KEY，略過 Gemini AI 自動審碼（不阻斷流程）。');
    process.exit(0);
  }

  const githubToken = (process.env.GITHUB_TOKEN || '').trim();
  const repo = (process.env.GITHUB_REPOSITORY || '').trim();
  const prNumber = String(process.env.PR_NUMBER || '').trim();

  if (!githubToken || !/^[^/\s]+\/[^/\s]+$/.test(repo) || !/^\d+$/.test(prNumber)) {
    console.warn(
      '⚠️ 缺少必要 GitHub PR 環境變數（GITHUB_TOKEN / GITHUB_REPOSITORY / PR_NUMBER），略過自動審碼。'
    );
    process.exit(0);
  }

  const agentsPath = path.join(rootDir, 'AGENTS.md');
  if (!fs.existsSync(agentsPath)) {
    console.warn('⚠️ 找不到根目錄 AGENTS.md，略過自動審碼。');
    process.exit(0);
  }

  const agentsMd = fs.readFileSync(agentsPath, 'utf8');
  const { diff, truncated, originalLength } = getPrDiff();

  if (!diff) {
    console.log('ℹ️ 本次 PR 與 origin/main 無程式碼差異，略過 AI 審碼。');
    process.exit(0);
  }

  console.log(
    `🔍 開始執行 Gemini AI 審碼（PR #${prNumber}，差異長度 ${originalLength} 字元${truncated ? '，已截斷至 25,000 字元' : ''}）...`
  );

  const prompt = buildPrompt(agentsMd, diff);
  const reviewText = await callGeminiReview(geminiApiKey, prompt);

  const footerNote = truncated
    ? `本次差異共 ${originalLength} 字元，已依上限自動截斷至前 ${MAX_DIFF_CHARS} 字元進行審查。`
    : `本次差異共 ${originalLength} 字元，已完整送審。`;

  const commentBody = [
    COMMENT_MARKER,
    '## 🤖 Gemini AI 自動審碼（對照 `AGENTS.md` 紅線）',
    '',
    reviewText,
    '',
    '---',
    `<sub>由 \`gemini-2.5-flash\` 自動產生｜${footerNote}</sub>`,
  ].join('\n');

  await upsertPrComment(repo, prNumber, githubToken, commentBody);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.warn(`⚠️ Gemini AI 自動審碼過程發生非阻斷性錯誤，已安全略過：${message}`);
  process.exit(0);
});
