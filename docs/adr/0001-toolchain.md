# ADR-0001: 團隊工具鏈與規則層

- 日期：2026-12-16
- 狀態：Accepted
- 決策者：Sir

## 背景
Jarvis 要以 GitHub 做「專業、有規律、可擴展」的程式與設計團隊。
需要一個輕量、可版本化、可審核的規則層，同時唔可以靠 Jarvis 自律（要機器可驗）。

## 決策
1. 規則層＝ `AGENTS.md`（根，≤100 行，命令 + NEVER/ALWAYS）＋ `.agents/skills/*/SKILL.md`（按需載入）＋ `docs/adr/`（決策紀錄）
2. 所有改動經 branch + PR；`main` 受 branch protection
3. CI（lint/test）由 Sir 落 `.github/workflows/*`；Jarvis 冇權寫
4. 索引＝ Supabase `projects` 表 `key_refs`（repo / docs_path / deploy）
5. Preview＝ Cloudflare Pages（每 PR 獨立 URL）
6. 唔用 memory-bank —— Supabase 係唯一 memory

## 選項比較
| 選項 | 決定 | 理由 |
|---|---|---|
| 單一巨型 AGENTS.md | 否 | 2026 ETH Zurich 研究：冗長指令檔降低成功率、推理成本 +20% |
| Sub-agent | 否 | 記憶分裂；TypingMind 工具清單鎖定 |
| TypingMind Agent Skills | 用 | progressive disclosure，SKILL.md 開放標準（2026-08-25 支援） |
| GitHub Pro | 用 | US$4/月，解鎖 private repo branch protection / code owners |

## 後果
- 好：規則可版本化、可 review、可 machine-check；新 repo 由 template 繼承
- 壞：每個新 repo 需約 5 分鐘 onboarding（手動）

## 可逆性
高：全部係文件，可 revert / 改 PR。
