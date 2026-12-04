# FactoryPulse
## Industrial Production Monitoring System

**Document type:** Software Requirements Specification (SRS) + Technical Design Specification
**Version:** 1.0
**Project type:** Industrial IoT / Manufacturing Execution System (MES) – Learning Project
**Target platforms:** Web Browser, Android Tablet, Android PDA
**Primary objective:** Build a working industrial production monitoring system with realtime data ingestion, mobile job management, offline synchronization and production analytics.

---

# 1. Project Overview

## 1.1. Business Context

FactoryPulse là hệ thống giám sát và quản lý hoạt động sản xuất tại nhà máy.

Hệ thống cho phép:
- Theo dõi trạng thái hoạt động của máy móc theo thời gian thực.
- Theo dõi sản lượng và hiệu suất sản xuất.
- Quản lý công việc (Job) của công nhân tại từng trạm.
- Ghi nhận sự kiện bắt đầu, tạm dừng, tiếp tục và kết thúc công việc.
- Ghi nhận lý do dừng máy.
- Nhận cảnh báo Andon.
- Đồng bộ dữ liệu từ thiết bị mobile khi mất kết nối mạng.
- Phân tích OEE và lịch sử hoạt động sản xuất.

## 1.2. Project Goals

Các mục tiêu kỹ thuật:

1. Xây dựng kiến trúc Frontend Web và Mobile sử dụng Vue 3 + TypeScript.
2. Xây dựng ứng dụng Android bằng UniApp.
3. Xây dựng hệ thống REST API bằng Spring Boot.
4. Tích hợp MQTT để tiếp nhận dữ liệu IoT.
5. Sử dụng WebSocket để truyền dữ liệu realtime.
6. Sử dụng Redis cho cache và quản lý dữ liệu realtime.
7. Sử dụng MySQL cho dữ liệu nghiệp vụ.
8. Sử dụng TimescaleDB cho dữ liệu telemetry.
9. Xây dựng cơ chế offline-first và synchronization trên mobile.
10. Đảm bảo hệ thống chịu được tối thiểu 200 events/second trong kịch bản kiểm thử.

## 1.3. Project Scope

### In Scope

- Authentication và Authorization.
- Machine Management.
- Production Dashboard.
- Realtime Machine Monitoring.
- Job Management.
- Andon Alert.
- Barcode / QR simulation.
- Offline operation.
- Data synchronization.
- OEE calculation.
- APK packaging.
- Docker deployment.
- Performance testing.

### Out of Scope

- Điều khiển trực tiếp PLC hoặc máy móc thật.
- Tích hợp hệ thống ERP thực tế.
- Quản lý nhân sự và tính lương.
- Thanh toán.
- Phát hành ứng dụng lên Google Play.
- Đảm bảo hoạt động production 24/7 ở môi trường nhà máy thật.

---

# 2. Technology Stack

## 2.1. Frontend Web

| Technology | Purpose |
|---|---|
| Vue 3 | UI framework |
| TypeScript | Static typing |
| Vite | Build tool |
| Pinia | State management |
| Vue Router | Routing |
| Axios | REST API |
| Apache ECharts | Data visualization |
| Day.js | Date handling |
| SCSS | Styling |

## 2.2. Mobile Application

| Technology | Purpose |
|---|---|
| UniApp | Cross-platform framework |
| Vue 3 | UI framework |
| TypeScript | Static typing |
| Pinia | State management |
| UniApp APIs | Device integration |
| SQLite | Local persistence |
| Native plugins | Barcode scanner integration |
| WebSocket | Realtime notifications |

Target platform: Android APK.

The mobile app must support Android tablet and PDA form factors.

## 2.3. Backend

| Technology | Purpose |
|---|---|
| Java 21 | Programming language |
| Spring Boot 3.x | Backend framework |
| Spring Security | Authentication / Authorization |
| JWT | Token authentication |
| MyBatis | SQL mapping |
| MySQL 8.x | Transactional database |
| Redis | Cache and realtime state |
| TimescaleDB | Time-series telemetry |
| Eclipse Paho MQTT | MQTT client |
| Spring WebSocket | Realtime communication |
| Flyway | Database migration |
| Maven | Build management |

## 2.4. Infrastructure

| Technology | Purpose |
|---|---|
| Docker | Containerization |
| Docker Compose | Local infrastructure |
| Eclipse Mosquitto | MQTT Broker |
| Nginx | Reverse proxy |
| Prometheus | Metrics |
| Grafana | Monitoring |
| k6 | Load testing |
| GitHub Actions | CI pipeline |

---

# 3. System Architecture

## 3.1. High-level Architecture

```text
                        FACTORYPULSE
                              |
             +----------------+----------------+
             |                                 |
       FRONTEND LAYER                     BACKEND LAYER
             |                                 |
       +-----+------+                 +--------+---------+
       |            |                 |                  |
   WEB APP      MOBILE APP        REST API          MQTT INGESTION
       |            |                 |                  |
       |            |                 |                  |
       +------------+-----------------+                  |
                    |                                    |
              HTTP / WebSocket                            |
                    |                                    |
              Spring Boot Application <-----------------+
                    |
        +-----------+-----------+
        |           |           |
      MySQL       Redis     TimescaleDB
        |
        |
    Business Data

MQTT FLOW:

Machine Simulator
       |
       v
MQTT Broker
       |
       v
Spring Boot MQTT Consumer
       |
       +---- Validate Event
       |
       +---- Deduplicate
       |
       +---- Persist Telemetry
       |
       +---- Update Machine State
       |
       +---- Publish WebSocket Event
```

## 3.2. Application Responsibilities

### Web Dashboard

- Hiển thị dữ liệu sản xuất.
- Hiển thị trạng thái máy.
- Hiển thị biểu đồ OEE.
- Theo dõi cảnh báo.
- Xem lịch sử hoạt động.

### Mobile Application

- Đăng nhập.
- Quét mã máy hoặc mã Job.
- Bắt đầu công việc.
- Tạm dừng công việc.
- Tiếp tục công việc.
- Kết thúc công việc.
- Ghi nhận lý do dừng máy.
- Nhận cảnh báo.
- Hoạt động offline.
- Đồng bộ dữ liệu.

### Backend

- Xác thực người dùng và thiết bị.
- Quản lý dữ liệu nghiệp vụ.
- Xử lý dữ liệu MQTT.
- Quản lý trạng thái máy.
- Quản lý Job.
- Quản lý transaction.
- Quản lý offline synchronization.
- Phát dữ liệu realtime.
- Tính toán OEE.

---

# 4. User Roles

## 4.1. Administrator

Permissions:
- Quản lý người dùng.
- Quản lý máy móc.
- Quản lý nhà máy.
- Xem toàn bộ Dashboard.
- Quản lý lý do dừng máy.

## 4.2. Supervisor

Permissions:
- Xem trạng thái máy.
- Xem sản lượng.
- Theo dõi OEE.
- Xác nhận và xử lý cảnh báo.
- Xem lịch sử Job.

## 4.3. Operator

Permissions:
- Xem máy được phân công.
- Start Job.
- Pause Job.
- Resume Job.
- Stop Job.
- Ghi nhận lý do dừng.
- Quét barcode / QR.

---

# 5. Functional Requirements

## FR-01: Authentication

### Description

Hệ thống hỗ trợ đăng nhập và xác thực người dùng bằng JWT.

### Features

- Login bằng username/password.
- Access token.
- Refresh token.
- Logout.
- Token expiration.
- Role-based authorization.
- Device identification.

### API

POST /api/v1/auth/login

POST /api/v1/auth/refresh

POST /api/v1/auth/logout

GET /api/v1/auth/me

### Acceptance Criteria

- Người dùng không đăng nhập không thể truy cập API yêu cầu authentication.
- Access token hết hạn phải được xử lý.
- Refresh token không hợp lệ phải yêu cầu đăng nhập lại.
- Người dùng không có quyền không thể thực hiện thao tác ngoài phạm vi.

---

## FR-02: Machine Management

### Description

Quản lý các máy sản xuất trong nhà máy.

### Machine Information

- Machine ID.
- Machine Code.
- Machine Name.
- Factory ID.
- Production Line.
- Location.
- Machine Type.
- Status.
- Last Updated At.
- Current Job ID.

### Machine Status

| Status | Description |
|---|---|
| RUNNING | Máy đang hoạt động |
| IDLE | Máy đang chờ |
| STOPPED | Máy đã dừng |
| MAINTENANCE | Đang bảo trì |
| OFFLINE | Không nhận được tín hiệu |

### Features

- Machine List.
- Machine Detail.
- Machine Status.
- Machine Timeline.
- Machine Search.
- Filter by Production Line.

---

## FR-03: Production Dashboard

### Description

Dashboard giám sát tình hình sản xuất realtime.

### Dashboard Widgets

1. Total Machines.
2. Running Machines.
3. Idle Machines.
4. Stopped Machines.
5. Active Andon Alerts.
6. Current Production.
7. OEE.
8. Machine Status Distribution.

### Charts

- OEE Trend.
- Production Trend.
- Machine Status Timeline.
- Downtime Pareto.
- Production Waterfall.

### Technical Requirements

- Apache ECharts.
- Realtime updates through WebSocket.
- Support 50+ machines.
- Efficient chart updates.
- Avoid unnecessary component re-rendering.
- Use data aggregation for high-frequency events.
- Support time range selection.

### Acceptance Criteria

- Dashboard hiển thị trạng thái của tối thiểu 50 máy.
- Dữ liệu được cập nhật realtime.
- Khi một máy thay đổi trạng thái, chỉ phần dữ liệu liên quan được cập nhật.
- Không khởi tạo lại ECharts instance mỗi lần nhận message.
- Chart instance được dispose khi component bị unmount.

---

## FR-04: Realtime Machine Monitoring

### Description

Hệ thống tiếp nhận dữ liệu telemetry từ máy móc thông qua MQTT.

### Telemetry Data

```json
{
  "eventId": "evt-000001",
  "factoryId": "FAC-001",
  "machineId": "MCH-001",
  "timestamp": "2026-12-03T08:30:00Z",
  "sequence": 1001,
  "status": "RUNNING",
  "temperature": 65.5,
  "speed": 1200,
  "productionCount": 150,
  "defectCount": 2
}
```

### MQTT Topic

```text
factory/{factoryId}/machines/{machineId}/telemetry
```

### Requirements

- Validate message schema.
- Validate machine ID.
- Validate timestamp.
- Handle duplicate events.
- Handle out-of-order events.
- Handle delayed events.
- Persist telemetry.
- Update machine state.
- Broadcast relevant updates through WebSocket.

### Acceptance Criteria

- Duplicate events không làm tăng production count hai lần.
- Dữ liệu đến muộn không ghi đè trạng thái mới hơn.
- Khi MQTT Broker restart, consumer có thể kết nối lại.
- Dữ liệu telemetry có thể truy vấn theo machine ID và thời gian.

---

## FR-05: WebSocket Connection Management

### Description

Web và Mobile nhận dữ liệu realtime từ Backend.

### Connection

```text
Client
  |
  v
WebSocket Connection
  |
  v
Authentication
  |
  v
Subscription
  |
  +---- Factory Events
  |
  +---- Machine Events
  |
  +---- Andon Events
  |
  +---- Job Events
```

### Event Types

- MACHINE_STATUS_CHANGED.
- MACHINE_TELEMETRY_UPDATED.
- ANDON_ALERT_CREATED.
- ANDON_ALERT_RESOLVED.
- JOB_STATUS_CHANGED.
- SYNC_COMPLETED.

### Requirements

- JWT authentication.
- Connection lifecycle management.
- Reconnection.
- Exponential backoff.
- Heartbeat.
- Subscription management.
- Message validation.
- Duplicate handling.
- Memory leak prevention.
- Cleanup on logout and application shutdown.

### Reconnection Strategy

Initial delay: 1 second.

Maximum delay: 30 seconds.

Exponential backoff with jitter.

### Acceptance Criteria

- Client tự kết nối lại sau khi mất mạng.
- Không tạo nhiều connection ngoài dự kiến.
- Không nhận dữ liệu của factory ngoài quyền truy cập.
- Không giữ listener sau khi component bị destroy.
- Client có thể đồng bộ lại trạng thái hiện tại sau khi reconnect.

---

## FR-06: Job Management

### Description

Quản lý công việc sản xuất trên Mobile App.

### Job Information

- Job ID.
- Job Code.
- Machine ID.
- Operator ID.
- Product Code.
- Planned Quantity.
- Actual Quantity.
- Start Time.
- End Time.
- Status.

### Job Status

```text
PENDING
   |
   v
RUNNING
   |
   v
PAUSED
   |
   v
RUNNING
   |
   v
COMPLETED
```

### Actions

- Start Job.
- Pause Job.
- Resume Job.
- Stop Job.

### Business Rules

- Không cho phép bắt đầu Job đã hoàn thành.
- Không cho phép Resume Job chưa từng Start.
- Một machine không được có hai Job đang RUNNING đồng thời.
- Pause phải có lý do.
- Stop phải lưu thời gian và operator.
- Mọi thao tác phải có event ID duy nhất.

### Acceptance Criteria

- Mọi thao tác được lưu vào lịch sử.
- Không tạo ra hai trạng thái RUNNING đồng thời cho cùng một máy.
- Backend xác thực trạng thái trước khi chấp nhận lệnh.
- Các thao tác offline được lưu lại để đồng bộ sau.

---

## FR-07: Barcode / QR Scanner

### Description

Cho phép Operator quét mã máy và mã Job.

### Features

- Camera scanning.
- Hardware scanner simulation.
- Parse QR payload.
- Validate machine code.
- Validate Job code.
- Navigate to Job Detail.

### QR Payload Example

```json
{
  "type": "MACHINE",
  "machineCode": "MCH-001"
}
```

### Requirements

- Support camera permission.
- Handle invalid QR.
- Prevent duplicate scan submission.
- Support hardware scanner input mode.
- Prepare native integration point for PDA SDK.

---

## FR-08: Offline-first Mobile Application

### Description

Mobile App phải tiếp tục hoạt động khi thiết bị mất Internet.

### Local Database

SQLite.

### Local Tables

1. local_jobs.
2. local_job_events.
3. sync_queue.
4. local_machine_cache.
5. local_sync_metadata.

### Offline Supported Actions

- View cached machine information.
- View assigned Jobs.
- Start Job.
- Pause Job.
- Resume Job.
- Stop Job.

### Local Event Structure

```json
{
  "eventId": "uuid",
  "deviceId": "DEVICE-001",
  "operatorId": "USER-001",
  "jobId": "JOB-001",
  "machineId": "MCH-001",
  "eventType": "PAUSE",
  "timestamp": "2026-12-03T08:45:00Z",
  "sequence": 3,
  "syncStatus": "PENDING"
}
```

### Sync Queue Status

| Status | Description |
|---|---|
| PENDING | Waiting to sync |
| SYNCING | Currently syncing |
| SYNCED | Successfully synchronized |
| FAILED | Failed and awaiting retry |
| CONFLICT | Requires conflict resolution |

### Synchronization Workflow

1. User performs an action.
2. Validate the action locally.
3. Save the event to SQLite.
4. Update local UI.
5. Check network connectivity.
6. Send pending events to Backend.
7. Backend validates event IDs and business rules.
8. Backend processes events in the required order.
9. Backend returns sync results.
10. Update local synchronization status.

### API

POST /api/v1/sync/events

GET /api/v1/sync/status

### Synchronization Requirements

- Event ID must be unique.
- Backend must support idempotency.
- Events must be ordered within the same Job/device stream.
- Retry must not create duplicate business actions.
- App restart must not lose pending events.
- Failed events must be inspectable.
- Conflicts must not be silently discarded.

### Acceptance Criteria

Scenario:

1. Operator starts Job A.
2. Device loses Internet.
3. Operator pauses Job A.
4. Operator resumes Job A.
5. Operator stops Job A.
6. Device is restarted.
7. Internet is restored.
8. All events are synchronized.

Expected result:

- Four events are preserved.
- Events are processed in order.
- No duplicate action is created.
- Server and local state become consistent.
- UI displays synchronization success.

---

## FR-09: Andon Alert

### Description

Hệ thống phát cảnh báo khi máy gặp sự cố hoặc dừng bất thường.

### Alert Types

- MACHINE_STOPPED.
- TEMPERATURE_HIGH.
- PRODUCTION_DELAY.
- MACHINE_OFFLINE.
- QUALITY_ISSUE.

### Alert Severity

- INFO.
- WARNING.
- CRITICAL.

### Features

- Create alert.
- Realtime notification.
- Alert list.
- Alert detail.
- Acknowledge alert.
- Resolve alert.
- Alert history.

---

## FR-10: OEE Calculation

### Description

Tính toán Overall Equipment Effectiveness.

### Formula

OEE = Availability × Performance × Quality

Availability:

Operating Time / Planned Production Time

Performance:

Ideal Cycle Time × Total Count / Operating Time

Quality:

Good Count / Total Count

### Requirements

- Calculate OEE by machine.
- Calculate OEE by production line.
- Calculate OEE by shift.
- Display OEE trend.
- Display downtime reasons.

### Important Note

The demo must use a clearly defined production calendar and ideal cycle time. Do not treat sample or simulated values as actual factory performance.

---

# 6. Database Design

## 6.1. MySQL – Transactional Data

Core tables:

| Table | Purpose |
|---|---|
| users | User accounts |
| roles | Roles |
| user_roles | User-role mapping |
| factories | Factory information |
| production_lines | Production lines |
| machines | Machine master data |
| products | Product information |
| jobs | Production jobs |
| job_events | Job action history |
| downtime_reasons | Downtime reasons |
| andon_alerts | Alert records |
| devices | Registered mobile devices |
| sync_events | Processed offline events |

## 6.2. TimescaleDB – Telemetry

Hypertable:

machine_telemetry

Columns:

- time
- event_id
- factory_id
- machine_id
- sequence
- temperature
- speed
- production_count
- defect_count
- machine_status

Requirements:

- Time-based partitioning.
- Machine-based indexing.
- Retention policy.
- Aggregated historical queries.

## 6.3. Redis

Use Redis for:

- Latest machine status.
- Machine dashboard summary.
- Cache factory configuration.
- Cache machine information.
- WebSocket-related ephemeral state when needed.

Redis must not be the authoritative source for Job transactions or event history.

---

# 7. API Specification

Base URL:

/api/v1

## Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | /auth/login | Login |
| POST | /auth/refresh | Refresh token |
| POST | /auth/logout | Logout |
| GET | /auth/me | Current user |

## Machines

| Method | Endpoint | Description |
|---|---|---|
| GET | /machines | Machine list |
| GET | /machines/{id} | Machine detail |
| GET | /machines/{id}/telemetry | Telemetry history |
| GET | /machines/{id}/timeline | Status timeline |

## Jobs

| Method | Endpoint | Description |
|---|---|---|
| GET | /jobs | Job list |
| GET | /jobs/{id} | Job detail |
| POST | /jobs/{id}/start | Start |
| POST | /jobs/{id}/pause | Pause |
| POST | /jobs/{id}/resume | Resume |
| POST | /jobs/{id}/stop | Stop |

## Dashboard

| Method | Endpoint | Description |
|---|---|---|
| GET | /dashboard/summary | Dashboard summary |
| GET | /dashboard/oee | OEE |
| GET | /dashboard/production | Production statistics |
| GET | /dashboard/downtime | Downtime statistics |

## Andon

| Method | Endpoint | Description |
|---|---|---|
| GET | /andon/alerts | Alert list |
| POST | /andon/alerts/{id}/acknowledge | Acknowledge |
| POST | /andon/alerts/{id}/resolve | Resolve |

## Synchronization

| Method | Endpoint | Description |
|---|---|---|
| POST | /sync/events | Submit offline events |
| GET | /sync/status | Synchronization status |

---

# 8. Non-functional Requirements

## 8.1. Performance

| Metric | Target |
|---|---|
| MQTT ingestion | ≥ 200 events/s |
| Sustained load test | 15 minutes |
| REST API p95 latency | ≤ 500 ms for agreed read endpoints |
| Realtime end-to-end p95 | ≤ 2 seconds |
| Dashboard | 50+ machines |
| WebSocket | Support 20 concurrent dashboard clients |
| Error rate | < 1% under target load |
| Duplicate processing | No duplicate business effects |

These targets apply to the defined demo environment and workload, not to every possible request or deployment configuration.

## 8.2. Reliability

- Reconnect after network interruption.
- Recover after application restart.
- Recover after MQTT Broker restart.
- Recover after Backend restart.
- Preserve offline events.
- Prevent duplicate Job actions.
- Handle token expiration.
- Handle partial synchronization failure.

## 8.3. Security

- JWT authentication.
- Role-based authorization.
- Password hashing.
- Validate all API inputs.
- Validate MQTT payloads.
- Protect WebSocket subscriptions.
- Use HTTPS/WSS in deployed environments.
- Do not store passwords or long-lived credentials in plaintext.
- Never expose secrets in the mobile APK.

## 8.4. Maintainability

- Modular architecture.
- Shared API contracts.
- Consistent error handling.
- Centralized logging.
- Unit tests.
- Integration tests.
- CI pipeline.
- Code review.

---

# 9. Repository Structure

```text
factory-pulse/
|
+-- apps/
|   |
|   +-- web/
|   |   +-- src/
|   |       +-- app/
|   |       +-- components/
|   |       +-- features/
|   |       |   +-- dashboard/
|   |       |   +-- machines/
|   |       |   +-- jobs/
|   |       |   +-- andon/
|   |       +-- services/
|   |       +-- stores/
|   |       +-- composables/
|   |       +-- router/
|   |       +-- types/
|   |
|   +-- mobile/
|       +-- pages/
|       +-- components/
|       +-- features/
|       |   +-- authentication/
|       |   +-- jobs/
|       |   +-- scanner/
|       |   +-- offline/
|       |   +-- synchronization/
|       +-- services/
|       +-- stores/
|       +-- database/
|       +-- native/
|       +-- types/
|
+-- backend/
|   +-- src/main/java/
|   |   +-- config/
|   |   +-- common/
|   |   +-- security/
|   |   +-- modules/
|   |       +-- auth/
|   |       +-- factory/
|   |       +-- machine/
|   |       +-- job/
|   |       +-- telemetry/
|   |       +-- dashboard/
|   |       +-- andon/
|   |       +-- synchronization/
|   |
|   +-- src/main/resources/
|       +-- application.yml
|       +-- db/migration/
|
+-- simulator/
|   +-- mqtt-device-simulator/
|   +-- websocket-load-simulator/
|   +-- test-data/
|
+-- infrastructure/
|   +-- docker/
|   +-- mosquitto/
|   +-- nginx/
|   +-- prometheus/
|   +-- grafana/
|
+-- docs/
|   +-- architecture/
|   +-- api/
|   +-- database/
|   +-- testing/
|   +-- deployment/
|
+-- scripts/
|
+-- docker-compose.yml
+-- README.md
```

---

# 10. Deployment Specification

## 10.1. Local Development

Run the infrastructure using Docker Compose:

- MySQL.
- Redis.
- TimescaleDB.
- Mosquitto.
- Spring Boot API.

Web and Mobile can run in development mode.

## 10.2. Production-like Deployment

Target environment: Ubuntu VPS.

Components:

- Nginx.
- Spring Boot.
- MySQL.
- Redis.
- TimescaleDB.
- Mosquitto.
- Prometheus.
- Grafana.

Requirements:

- Environment-specific configuration.
- Persistent database volumes.
- Health checks.
- Database migrations.
- Application logs.
- Backup scripts.
- HTTPS.
- Reverse proxy.
- Restart policies.

## 10.3. Android APK Build

Build using HBuilderX / UniApp Android packaging workflow.

Expected output:

factory-pulse-android.apk

Requirements:

- Android application ID.
- Application name.
- Version name.
- Version code.
- App icon.
- Splash screen.
- Android permissions.
- Release signing configuration.

APK must be installable on a physical Android device.

## 10.4. Build Verification

- Install APK.
- Login.
- Load assigned Jobs.
- Start and stop a Job.
- Disconnect network.
- Perform offline actions.
- Restart application.
- Restore network.
- Verify synchronization.
- Verify WebSocket updates.

---

# 11. Testing Strategy

## Unit Testing

Frontend:
- Component tests.
- Composable tests.
- State management tests.
- Synchronization queue tests.

Backend:
- Service tests.
- Repository tests.
- Business rule tests.
- Idempotency tests.

## Integration Testing

- REST API + MySQL.
- MQTT + Backend.
- Redis cache.
- WebSocket.
- Offline synchronization.
- JWT refresh.

## Performance Testing

Use k6 for REST and WebSocket testing, and an MQTT simulator for ingestion testing.

Test scenarios:

1. 50 machines × 4 events/second.
2. 200 events/second sustained for 15 minutes.
3. 20 concurrent dashboard clients.
4. MQTT Broker restart.
5. Backend restart.
6. Database slowdown.
7. Network interruption.
8. Duplicate event injection.
9. Delayed event injection.

## Mobile Testing

- Online operation.
- Offline operation.
- App background / foreground.
- App killed and reopened.
- Local database recovery.
- Synchronization failure.
- Token expiration.
- Android permission denial.

---

# 12. Definition of Done

The project is considered complete when:

- [ ] Web Dashboard is accessible.
- [ ] Android APK is successfully built and installed.
- [ ] User can authenticate.
- [ ] Machine data is displayed.
- [ ] MQTT simulator generates machine telemetry.
- [ ] Backend processes at least 200 events/second in the defined test environment.
- [ ] WebSocket delivers machine status updates.
- [ ] ECharts visualizes historical and realtime data.
- [ ] User can perform Job actions from Mobile.
- [ ] Mobile supports offline operation.
- [ ] Offline events survive application restart.
- [ ] Events synchronize after connectivity recovery.
- [ ] Duplicate events do not cause duplicate business effects.
- [ ] System can recover from MQTT and Backend restart.
- [ ] Performance test results are documented.
- [ ] Deployment instructions are available.

---

# 13. Expected Deliverables

1. GitHub repository.
2. Web application.
3. Android APK.
4. Spring Boot Backend.
5. Docker Compose infrastructure.
6. MQTT Device Simulator.
7. Database schema and migration scripts.
8. API documentation.
9. Architecture diagrams.
10. Performance test report.
11. Deployment guide.
12. Demo video showing online/offline/realtime workflows.

**Final Objective:**

FactoryPulse must be a working end-to-end application that demonstrates the ability to design, develop, test, deploy and troubleshoot a small industrial IoT monitoring system.

The project should prioritize correctness, reliability and observability over unnecessary feature quantity.