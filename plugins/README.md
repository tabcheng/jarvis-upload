# plugins/

TypingMind plugin JSON 嘅 source of truth（`__GH_KEY__` 係 placeholder — **冇真 key**）。

## jarvis-github-v3.json

- 對應：Supabase Edge Function `github` v3（deployment version 4）+ plugin v3（15 functions）
- 用法：TypingMind → Plugins → Jarvis GitHub → JSON Editor → **Load from GitHub** → 貼 raw URL
  - raw URL：`https://raw.githubusercontent.com/tabcheng/jarvis-upload/main/plugins/jarvis-github-v3.json`
- ⚠️ Load 完之後，把 `__GH_KEY__` 全數 replace 成 `github_credentials.api_key`（row id=1）先 Save — 呢個係唯一嘅手動步驟（因為 public repo 唔可以放真 key）

## 更新流程

改 plugin → 改呢個檔案（PR）→ merge → Sir 用 Load from GitHub 重新載入 → 貼返 key → Save。
