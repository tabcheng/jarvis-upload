import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// 只讀本地靜態檔；外部（CDN）請求一律 abort，令截圖唔受網絡影響。
async function blockExternal(page: Page) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:8080/')) return route.continue();
    return route.abort();
  });
}

test.describe('visual regression', () => {
  test.beforeEach(async ({ page }) => {
    await blockExternal(page);
  });

  test('index — PIN 閘（未登入）', async ({ page }) => {
    await page.goto('/index.html');
    await expect(page.locator('#pinbox')).toBeVisible();
    await expect(page).toHaveScreenshot('index-pin.png', { fullPage: true });
  });

  test('home', async ({ page }) => {
    await page.goto('/home.html');
    await expect(page).toHaveScreenshot('home.png', { fullPage: true });
  });

  test('privacy', async ({ page }) => {
    await page.goto('/privacy.html');
    await expect(page).toHaveScreenshot('privacy.png', { fullPage: true });
  });
});
