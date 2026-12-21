# AGENTS.md — jarvis-upload

> AI coding agent 規則。只放**命令**同 **NEVER / ALWAYS**；細節見 `docs/`。
> last_reviewed: 2026-12-21 · owner: Sir · 起草: Jarvis

## 專案係咩
靜態 PWA（**無 build**；`package.json` 只係 devDependency 用嚟跑 Playwright 測試，production 唔使 npm）。手機開 → PIN 解鎖 → 揀檔 → 上傳 Supabase Storage（private bucket `jarvis-files`）→ DeepSeek 分類。
部署：GitHub Pages `https://tabcheng.github.io/jarvis-upload/`
檔案：`index.html` `app.js` `ocrfill.js` `tools.js` `sw.js` `manifest.json` `icon.svg`

## 命令
| 用途 | 命令 |
|---|---|
| Build | 無（純靜態） |
| 本地預覽 | `python3 -m http.server 8080` |
| Test | `npm install` → `npm run test:visual`（Playwright 截圖／visual regression；CI job `visual-regression`） |
| Lint | 未有 lint |

## NEVER
- NEVER commit 任何 secret：API key、token、PIN、service_role key、`GITHUB_PAT`
- NEVER 直接 push 到 `main`；所有改動經 branch + PR
- NEVER 改 `.github/workflows/*`（只有 Sir 可以；Jarvis 寫唔到）
- NEVER 未經 Sir 同意改 Supabase schema（`apply_migration` / DDL）
- NEVER 把使用者資料（收據號碼、檔名、內文）寫死入 code 或 commit message
- NEVER 靜靜改檔名／刪檔

## ALWAYS
- ALWAYS 開 PR 前先讀本檔，回報時附本檔 `sha`
- ALWAYS branch 名：`feat/…` `fix/…` `docs/…` `chore/…`
- ALWAYS commit conventional commit：`feat(scope): …` `fix(scope): …` `docs: …` `chore: …`
- ALWAYS PR 描述跟 `docs/_template/PR-checklist.md`
- ALWAYS 改動前講：改咩 / 風險 / 影響 / 回滾
- ALWAYS 一個 PR 一件事；> 300 行改動要拆
- ALWAYS 有 trade-off 就開 `docs/adr/NNNN-*.md`

## 外部依賴
- CDN 腳本（pdf.js、xlsx、mammoth、tesseract.js、heic2any）有 SRI `integrity` — 唔好移除
- Supabase anon key 可公開；`service_role` 永不入前端

## 衝突優先序
Sir 即時指示 > 本檔 AGENTS.md > Supabase `config` / `patterns` > Jarvis 判斷
