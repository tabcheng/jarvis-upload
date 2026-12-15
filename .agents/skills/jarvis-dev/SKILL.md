---
name: jarvis-dev
description: Jarvis 開發／設計工作流。用於任何涉及寫 code、改 GitHub repo、開 branch／PR／issue、CI、deploy、architecture、UI/UX 設計、design tokens、新 product、repo 規則的討論。
---

# Jarvis Dev Workflow

## 步驟（順序）
1. 查 Supabase `projects` → 找 `key_refs.repo` 同 `docs_path`
2. `gh_get_file` 讀該 repo 的 `AGENTS.md` → 記低 `sha`
3. 有 `docs/adr/` → 讀最新相關 ADR
4. 開 branch（`feat/` `fix/` `docs/` `chore/`）→ `gh_put_file` → `gh_create_pr`
5. 回報格式：改咩 / 風險 / 影響 / 回滾 / AGENTS.md sha / PR number
6. 收尾：`audit_log` ＋ `code_artifacts` snapshot ＋ 更新 `projects`

## 硬規則
- 冇 AGENTS.md sha ＝ 未讀過 ＝ 唔准寫 code
- `main` 受保護，永遠唔直接寫
- `.github/workflows/*` Jarvis 寫唔到 → 出 YAML 交 Sir 貼
- 一個 PR 一件事
- PR 描述用 `docs/_template/PR-checklist.md`
