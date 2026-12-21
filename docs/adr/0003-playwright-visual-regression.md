# ADR-0003: Playwright 截圖／visual regression（Phase 4 第一項）

- 日期：2026-12-21
- 狀態：Accepted
- 決策者：Sir（2026-12-21「先做 a」）

## 背景
Phase 4 可選項目之一。`jarvis-upload` 之前冇任何自動測試（AGENTS.md：Test 未有自動測試）。
目標：UI 一改就自動截圖＋同 baseline 比較（visual regression），唔靠肉眼。

## 決策
- 用 Playwright（`@playwright/test`）＋ Chromium headless，只做 **devDependency**。
- production 仍然係「無 build、無 npm」純靜態檔；`package.json` 只服務測試。
- 測試範圍（v1）：`index.html` 未登入 PIN 閘、`home.html`、`privacy.html`。
- 截圖條件：viewport 390×844、deviceScaleFactor 1、service worker 封鎖、**外部請求一律 abort**（唔受 CDN／網絡影響，可重現）。
- Baseline：`tests/visual.spec.ts-snapshots/*.png`（Linux runner）commit 入 repo。
- 門檻：`maxDiffPixelRatio: 0.002`。
- CI：新增 job `visual-regression`；workflow 檔在 `docs/ci-visual.yml`，由 Sir 貼入 `.github/workflows/visual.yml`（Jarvis 寫唔到 workflow）。
- 首次 baseline：workflow_dispatch 加 `update_baseline=true` → `--update-snapshots` 並自動 commit PNG。

## 後果
- 好：UI 改動有自動截圖＋diff；PR 有 artifact 可睇；唔會靜靜爆版。
- 壞：多一個 dev dependency（`node_modules` ~）；baseline 綁 Linux／Chromium 版本（upgrade 要重生 baseline）。
- 未做：已登入 panel 截圖（要 mock API）、Cloudflare Pages preview URL 截圖（之後可加）。

## 可逆性
高：revert 個 PR 即可；唔影響 production 檔案。
