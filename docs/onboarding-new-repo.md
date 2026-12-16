# 新 repo onboarding（5 步）

前提：由 template repo 開新 repo（GitHub → **Use this template**）。
template 已帶住：`AGENTS.md`、`.github/workflows/ci.yml`、`.github/pull_request_template.md`、`.github/CODEOWNERS`。

| # | 步驟 | 邊個做 |
|---|---|---|
| 1 | Supabase `config.github_policy.allowedRepos` 加 `tabcheng/<repo>` | Jarvis 出 SQL，Sir 批 |
| 2 | 確認 `.github/workflows/ci.yml` 有喺新 repo（template 帶住） | Sir 望一眼 |
| 3 | branch protection：Settings → Branches → `main` → require PR + require status check `static-checks` + no force push（require approvals **0**；唔好開 require review from code owners） | Sir |
| 4 | Cloudflare Pages：Workers & Pages → Create → Pages → Connect to Git → preset None、build command 空白、output dir `/` | Sir |
| 5 | Supabase `projects` insert 一行（`key_refs`: repo / docs_path / deploy） | Jarvis |

之後：開第一個 PR → CI 綠 → merge → 睇 preview URL。
