# ADR-0002: 三個 repo 分工（upload / ops / plugins）

- 日期：2026-12-16
- 狀態：Accepted
- 決策者：Sir

## 背景
早期只有 `jarvis-upload` 一個 public repo。之後 Edge Function 源碼、TypingMind plugin JSON、Skill 都搬入 GitHub。
一個 repo 唔應該同時做三件事（網頁 / 後端源碼 / agent 設定）。

## 決策
| repo | 可見性 | 內容 |
|---|---|---|
| `tabcheng/jarvis-upload` | public | upload PWA（index.html / app.js / …）＋ AGENTS.md ＋ docs/adr ＋ docs/_template |
| `tabcheng/jarvis-ops` | private | 5 個 Supabase Edge Function 源碼（`supabase/functions/*/index.ts`）＋ `docs/edge-functions.md` ＋ ci.yml（deno check）|
| `tabcheng/jarvis-plugins` | public | TypingMind plugin JSON（`jarvis-github.json` / `jarvis-gcal.json`）＋ `.agents/skills/jarvis-dev/SKILL.md` |

- `config.github_policy.allowedRepos` = 三個 repo
- `jarvis-upload` 舊 `.agents/skills/jarvis-dev/SKILL.md` 已刪（2026-12-16）
- 新 repo onboarding：`docs/onboarding-new-repo.md` 5 步

## 後果
- 好：public repo 只放本來公開嘅嘢；private repo 放後端源碼；plugin/skill 可以被 TypingMind 以 URL 讀取
- 壞：3 個 repo 要分別設 CI ＋ branch protection

## 可逆性
高：全部係文件／git，可 revert。
