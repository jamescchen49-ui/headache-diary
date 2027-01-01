import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const APP_NAME = '頭痛日記';
const APP_ID = 'com.headachediary.app';
const rawRunNumber = Number(process.env.GITHUB_RUN_NUMBER);
const versionCode = Number.isInteger(rawRunNumber) && rawRunNumber > 0 ? rawRunNumber : 1;
const versionName = `1.0.${versionCode}`;

function copyIndexToWww() {
  const srcIndex = path.join(rootDir, 'index.html');
  const wwwDir = path.join(rootDir, 'www');
  const destIndex = path.join(wwwDir, 'index.html');

  if (!fs.existsSync(srcIndex)) {
    throw new Error(`找不到根目錄檔案：${srcIndex}`);
  }

  fs.mkdirSync(wwwDir, { recursive: true });
  fs.copyFileSync(srcIndex, destIndex);
  console.log(`[prepare-android] 已複製 index.html -> www/index.html`);

  const srcIcon = path.join(rootDir, 'assets', 'icon-only.png');
  if (fs.existsSync(srcIcon)) {
    const destAssetsDir = path.join(wwwDir, 'assets');
    fs.mkdirSync(destAssetsDir, { recursive: true });
    fs.copyFileSync(srcIcon, path.join(destAssetsDir, 'icon-only.png'));
    console.log(`[prepare-android] 已複製 assets/icon-only.png -> www/assets/icon-only.png`);
  }
}

function patchBuildGradle() {
  const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`找不到 Android build.gradle：${gradlePath}（請先執行 npx cap add android）`);
  }

  let content = fs.readFileSync(gradlePath, 'utf8');
  const versionCodeRegex = /(\bversionCode\s*(?:=\s*)?)\d+/;
  const versionNameRegex = /(\bversionName\s*(?:=\s*)?)["'][^"']*["']/;

  if (!versionCodeRegex.test(content)) {
    throw new Error('android/app/build.gradle 中找不到 versionCode 設定');
  }
  if (!versionNameRegex.test(content)) {
    throw new Error('android/app/build.gradle 中找不到 versionName 設定');
  }

  content = content.replace(versionCodeRegex, `$1${versionCode}`);
  content = content.replace(versionNameRegex, `$1"${versionName}"`);

  fs.writeFileSync(gradlePath, content, 'utf8');
  console.log(`[prepare-android] 已更新 build.gradle：versionCode=${versionCode}, versionName="${versionName}"`);
}

function patchStringsXml() {
  const stringsPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml');
  if (!fs.existsSync(stringsPath)) {
    throw new Error(`找不到 strings.xml：${stringsPath}`);
  }

  let content = fs.readFileSync(stringsPath, 'utf8');
  const appNameRegex = /(<string\s+name="app_name">)[^<]*(<\/string>)/;

  if (appNameRegex.test(content)) {
    content = content.replace(appNameRegex, `$1${APP_NAME}$2`);
  } else {
    content = content.replace(
      /<\/resources>/,
      `    <string name="app_name">${APP_NAME}</string>\n</resources>`
    );
  }

  const titleRegex = /(<string\s+name="title_activity_main">)[^<]*(<\/string>)/;
  if (titleRegex.test(content)) {
    content = content.replace(titleRegex, `$1${APP_NAME}$2`);
  }

  fs.writeFileSync(stringsPath, content, 'utf8');
  console.log(`[prepare-android] 已確認 strings.xml 的 app_name 為「${APP_NAME}」`);
}

function patchMainActivity() {
  const packagePath = path.join(...APP_ID.split('.'));
  const mainActivityPath = path.join(
    rootDir,
    'android',
    'app',
    'src',
    'main',
    'java',
    packagePath,
    'MainActivity.java'
  );

  fs.mkdirSync(path.dirname(mainActivityPath), { recursive: true });

  const javaSource = `package ${APP_ID};

import android.content.Context;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new AndroidPrintBridge(webView), "AndroidPrint");
        }
    }

    public class AndroidPrintBridge {
        private final WebView webView;

        public AndroidPrintBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public void print(final String jobName) {
            final String safeJobName = (jobName != null && !jobName.trim().isEmpty())
                ? jobName.trim()
                : "${APP_NAME}";

            runOnUiThread(() -> {
                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    return;
                }
                PrintDocumentAdapter printAdapter = webView.createPrintDocumentAdapter(safeJobName);
                PrintAttributes attributes = new PrintAttributes.Builder().build();
                printManager.print(safeJobName, printAdapter, attributes);
            });
        }
    }
}
`;

  fs.writeFileSync(mainActivityPath, javaSource, 'utf8');
  console.log(`[prepare-android] 已修補 MainActivity.java 並註冊 AndroidPrint 原生列印橋接`);
}

copyIndexToWww();
patchBuildGradle();
patchStringsXml();
patchMainActivity();
