# FactoryPulse — Project Instructions

## Mission

FactoryPulse là hệ thống giám sát sản xuất công nghiệp (dự án học tập). Đặc tả: `docs/FactoryPulse-SRS.md`. Lộ trình: `docs/learning/ROADMAP.md`.

## Language

- Giải thích, tài liệu, mô tả PR, review comment: tiếng Việt, giữ thuật ngữ kỹ thuật tiếng Anh.
- Branch, commit message, PR title: tiếng Anh theo format trong `.claude/rules/`.

## Rules

Đọc và tuân theo các file trong `.claude/rules/`:

| File | Nội dung |
|---|---|
| `git-workflow.md` | Quy trình issue → branch → commit → PR → review → merge |
| `git-branch.md` | Format tên branch `<type>/<issue-id>-<short-description>` |
| `git-commit.md` | Format commit `(#<issue-id>) <type>: <message>` |
| `pull-request.md` | PR title, chọn template, ngôn ngữ, hướng dẫn review |
| `coding-standards.md` | Quy ước code |
| `documentation.md` | Quy ước tài liệu |

Issue template: `.github/ISSUE_TEMPLATE/`. PR template: `.github/PULL_REQUEST_TEMPLATE/`.

## Repository layout

| Path | Nội dung |
|---|---|
| `packages/contracts` | Type dùng chung (REST, WebSocket, sync) — nguồn sự thật cho API |
| `packages/realtime` | WebSocket client TS thuần (reconnect, heartbeat, dedupe) dùng chung cho web và mobile |
| `mock-server` | Mock REST + WebSocket + sync có chaos mode |
| `apps/web` | Web dashboard Vue 3 |
| `apps/mobile` | App UniApp (chưa làm) |
| `backend` | Spring Boot (Phase 5, chưa làm) |
| `docs/architecture/adr` | Architecture Decision Records |
| `docs/guide` | Hướng dẫn thao tác và vận hành |

## Engineering

- pnpm workspace, Node 22. Trước khi mở PR: `pnpm typecheck`, `pnpm test`, `pnpm build`.
- Dùng type từ `@factory-pulse/contracts`, không khai báo lại DTO trong app.
- Không commit secrets hay `.env`.
- Mọi PR phải có ảnh chụp màn hình: lưu ở `audit/<issue-id>/` (gitignore, không commit), gửi kèm trong thread Claude, liệt kê trong mục **Ảnh chụp màn hình** của PR. Chi tiết: `.claude/rules/pull-request.md`.
