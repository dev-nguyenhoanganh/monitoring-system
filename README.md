# FactoryPulse

Industrial production monitoring system — learning project.

- Spec: [docs/FactoryPulse-SRS.md](docs/FactoryPulse-SRS.md)
- Learning roadmap & gap analysis: [docs/learning/ROADMAP.md](docs/learning/ROADMAP.md)
- **Bản demo chạy ngay trên trình duyệt:** https://dev-nguyenhoanganh.github.io/monitoring-system/ (dữ liệu giả lập, reset khi tải lại trang)
- **Bản demo app mobile cho Operator:** https://dev-nguyenhoanganh.github.io/monitoring-system/mobile/ (mở trên điện thoại hoặc bật chế độ mobile trong DevTools)
- **Bản demo trên Firebase Hosting:** https://factory-pulse-demo.web.app/ (web) và https://factory-pulse-demo.web.app/mobile/ (mobile)
- **Hướng dẫn thao tác và vận hành (tiếng Việt):** [docs/guide/README.md](docs/guide/README.md)

## Layout

| Path | What | Phase |
|---|---|---|
| `packages/contracts` | Shared TS types (REST, WS, sync) | 0 |
| `packages/realtime` | Shared WebSocket client (reconnect, heartbeat, dedupe) for web + mobile | 2, 3 |
| `mock-server` | Node mock REST + WS + sync with chaos modes | 0 |
| `apps/web` | Vue 3 dashboard | 1, 2, 4 |
| `apps/mobile` | UniApp Android app | 3 |
| `backend` | Spring Boot API + MQTT consumer + WebSocket | 5 |
| `simulator` | MQTT device simulator, load tools | 5 |
| `infrastructure` | Mosquitto, Nginx, Prometheus, Grafana config | 5 / 6 |
| `docs` | ADRs, API, testing, UX notes | all |

Frontend-first: phases 0–4 run against `mock-server` only. Docker infrastructure is needed from Phase 5.

## Quick start

Requires Node 22 (`.nvmrc`) and pnpm 10 (`corepack enable`).

```powershell
pnpm install
pnpm dev           # mock server :4000 + web dashboard http://localhost:5173 (see apps/web/README.md)
pnpm dev:chaos     # same, with mock chaos mode
pnpm mock          # mock server at http://localhost:4000 (see mock-server/README.md)
pnpm mock:chaos    # same, with chaos mode and 60s access tokens
pnpm typecheck
pnpm test
pnpm build
```

Architecture decisions: [docs/architecture/adr](docs/architecture/adr).

## Backend infrastructure (Phase 5)

```powershell
Copy-Item .env.example .env
docker compose up -d
docker compose ps
```

Smoke-test MQTT (two terminals):

```powershell
docker compose exec mosquitto mosquitto_sub -t "factory/#" -v
```

```powershell
docker compose exec mosquitto mosquitto_pub -t "factory/FAC-001/machines/MCH-001/telemetry" -m '{\"eventId\":\"evt-1\",\"status\":\"RUNNING\"}'
```

| Service | Host port |
|---|---|
| MySQL 8.4 | 3306 |
| Redis 7 | 6379 |
| TimescaleDB (PG16) | 5432 |
| Mosquitto MQTT / WS | 1883 / 9001 |
