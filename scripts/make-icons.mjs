import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = process.cwd();
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const browser = await chromium.launch({ executablePath: chromePath, headless: true });

async function shot(html, out, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.resolve(root, html)).href);
  await page.screenshot({ path: path.resolve(root, out) });
  await page.close();
  console.log('wrote', out);
}

await shot('scripts/icon.html', 'web/public/icons/icon-512.png', 512);
await shot('scripts/icon.html', 'web/public/icons/icon-192.png', 192);
await shot('scripts/icon.html', 'web/public/icons/apple-touch-icon.png', 180);
await shot('scripts/icon-maskable.html', 'web/public/icons/icon-maskable-512.png', 512);

await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
process.exit(0);
