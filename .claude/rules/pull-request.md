# Pull Request Rules

### PR Title Format

```text
(#<issue-id>) <type>: <short-description>
```

Example:

```
(#5) feat: add vue web dashboard foundation
```

### Rules

- Every Pull Request must reference exactly one GitHub Issue.
- The issue ID must match the current branch and commit messages.
- The PR type must match the branch type.
- Use the corresponding PR template based on the issue type.
- The PR title must follow the defined format.
- Include `Closes #<issue-id>` in the PR description to automatically close the issue after merging.
- All relevant checklist items must be completed before requesting review.
- Do not merge unrelated changes into the same Pull Request.
- Merge only with **Squash and merge** (the only allowed method); the PR title becomes the squash commit title, so it must follow the PR title format. In this repository Claude may merge after reviewing the PR (see `git-workflow.md` step 9).
- Do not merge without passing CI checks, when checks are configured.
- Breaking changes must be explicitly documented.
- Every Pull Request must include screenshots (see **Screenshots** below). A PR whose screenshot section is empty (no screenshots and no stated reason) is not ready for review or merge.

### Screenshots

Every PR, whatever its type, needs screenshots as evidence that the change was verified.

| Rule | Chi tiết |
|---|---|
| Ai chụp | Người hoặc phiên Claude làm PR chụp trong bước Verify, trước khi mở PR |
| Lưu ở đâu | `audit/<issue-id>/NN-<short-description>.png` ở gốc repo, ví dụ `audit/62/01-pr-template.png` |
| Commit | **Không.** `audit/` nằm trong `.gitignore`; ảnh không vào repo |
| Gửi ở đâu | Đính kèm ảnh vào thread Claude của task (project chat), vì repo không giữ ảnh |
| Ghi trong PR | Mục **Ảnh chụp màn hình** của template: bảng liệt kê từng ảnh (tên file, nội dung, cách tái hiện) |

Chụp gì:

- Thay đổi UI (`feat`, `fix`, `style`, `perf`, `refactor` chạm UI): màn hình chạy thật trên app; `fix` và `style` chụp trước / sau; nếu có layout phone thì chụp cả viewport phone.
- Thay đổi không có UI (`docs`, `ci`, `build`, `test`, `chore`, `revert`): ảnh bằng chứng, ví dụ trang tài liệu đã render, tab Checks của PR, kết quả `pnpm test` / `pnpm build` trong terminal.
- Không chụp secrets, token, `.env` hay dữ liệu cá nhân. Che hoặc bỏ ảnh có thông tin đó.

Nếu ảnh không chụp được (ví dụ chưa có môi trường), ghi rõ lý do trong mục **Ảnh chụp màn hình** thay vì để trống. Xóa dòng placeholder `01-...png` của template trước khi mở PR.

Hạn chế đã chấp nhận: vì ảnh không commit, người chỉ đọc PR trên GitHub (và bot review trong CI) chỉ thấy bảng mô tả, không thấy ảnh. Ảnh gốc nằm trong thread Claude của task.

### Language

- Write the whole PR description in **Vietnamese**: every template heading, checklist item and explanation. Keep important English technical terms (for example `Root Cause`, `Acceptance Criteria`, `edge case`).
- Keep the **PR title** in English, using the title format above. The squash merge turns the PR title into the commit title on `main`, and commit messages must follow `git-commit.md` (English, lowercase, imperative).
- Review comments and replies to reviewers are also written in Vietnamese.

### Review Guide

- Every template ends with a **Hướng dẫn review** section: the review steps specific to that change type.
- Keep that section in the PR description. Claude does not tick it; the reviewer ticks each step after checking it.
- Claude may add PR-specific review steps under it (for example, which file to read first, or how to run the app).

### Template Selection

Use the corresponding template from:

`.github/PULL_REQUEST_TEMPLATE/`

| Type     | Template    |
| -------- | ----------- |
| feat     | feat.md     |
| fix      | fix.md      |
| docs     | docs.md     |
| style    | style.md    |
| refactor | refactor.md |
| perf     | perf.md     |
| test     | test.md     |
| build    | build.md    |
| ci       | ci.md       |
| chore    | chore.md    |
| revert   | revert.md   |
