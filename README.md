<div align="center">
 
# Barber Queue Management System
 
**Discover a barbershop, book a slot, pay by UPI and watch your place in the queue, live.**
 
A role-based full-stack web application that replaces walk-in chaos with transparent, capacity-aware, per-barber queues.
 
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0.16%2B-4479A1?logo=mysql&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/backend%20tests-106%20passing-2EA44F)
 
</div>
 
---
 
## Table of contents
 
1. [Why this project](#1-why-this-project)
2. [Key features](#2-key-features)
3. [Tech stack and why](#3-tech-stack-and-why)
4. [System architecture](#4-system-architecture)
5. [Core workflow](#5-core-workflow)
6. [Engineering highlights](#6-engineering-highlights)
7. [Security](#7-security)
8. [Validation](#8-validation)
9. [Performance and query optimization](#9-performance-and-query-optimization)
10. [Project structure](#10-project-structure)
11. [Database](#11-database)
12. [API overview](#12-api-overview)
13. [Getting started](#13-getting-started)
14. [Environment variables](#14-environment-variables)
15. [Testing](#15-testing)
16. [Design decisions and trade-offs](#16-design-decisions-and-trade-offs)
17. [Known limitations and roadmap](#17-known-limitations-and-roadmap)
18. [Team](#18-team)
19. [License](#19-license)
 
---
 
## 1. Why this project
 
Barbershops run on walk-ins. Customers do not know how long they will wait, and shops cannot tell a full day from a quiet one. Prebooked customers get squeezed out when the walk-in crowd arrives early.
 
**Barber Queue Management System (BQMS)** solves this with three ideas:
 
- **Server-trusted booking.** Price, offers and queue capacity are computed on the server. The client is never trusted.
- **Accepted-only queue.** A booking enters the queue only after the shop verifies the UPI payment, so the queue always reflects real, paid demand.
- **Fair scheduling.** Scheduled customers are protected: walk-in bookings are limited so that a prebooked slot is never starved, and scheduled customers are pushed into the queue automatically when their time approaches.
 
---
 
## 2. Key features
 
### Customers
- Browse approved shops with services, barbers, photos, offers and ratings.
- Book for **yourself or another person** (beneficiary), for now or a scheduled time.
- Server-generated **price quote**, then pay via the shop's **UPI QR** and submit the reference.
- Live **queue position, status and ETA**, pushed to the browser over **Server-Sent Events** (no polling).
- Request service changes, review completed visits, raise complaints.
- Sign in with **email OTP or password**; profile shows recent bookings, payments, complaints and reviews.
 
### Shop owners, co-owners and staff
- Create and manage shops, services, barbers, photos, weekly hours and an annual schedule.
- **Per-barber queue limit** (positive integer, enforced at booking time).
- Accept or decline payments, advance tickets (*Your Turn, In Service, Completed*), handle no-shows and skips.
- **Offers and schemes:** promo codes, BOGO and happy-hour pricing.
- **Emergency closures** and service unavailability with customer notification.
- **Co-owners** with shop-scoped, permission-based access.
 
### Administrators
- Approve, reject or suspend shops (5 days, 10 days or permanent; temporary suspensions lift themselves).
- Platform views for payments, refunds, reviews, customers, security and audit logs.
- Broadcast messages (in-app and/or email) to one person or a group.
- **AI-assisted complaint handling:** complaint to LLM-drafted owner email, reviewed by the admin before sending.
 
### Operations
- **Closure handling:** affected bookings go on hold; each customer chooses *wait* or *refund*; refunds capture a phone number for the shop and admin.
- Reliable **email via a database outbox** with retries.
- Automatic **scheduled-to-queue promotion** and **suspension watcher** background workers.
 
---
 
## 3. Tech stack and why
 
| Layer | Technology | Why we chose it |
|---|---|---|
| Frontend | **React 19, Vite 8, React Router 7, Tailwind CSS 3, Axios** | Component-based role layouts, fast builds and HMR, utility-first styling, centralised HTTP client with JWT handling. |
| Backend | **Node.js (ES modules), Express 5** | One language across the stack; async I/O suits long-lived SSE streams and email workloads; Express 5 handles async errors natively. |
| Database | **MySQL 8.0.16+** | Relational integrity for money and bookings: transactions, `SELECT ... FOR UPDATE` row locks, foreign keys, `CHECK` constraints, composite indexes. |
| Validation | **Zod 4** | Runtime schemas as a single source of truth, with coercion and clear errors. |
| Auth | **JWT + bcryptjs** | Stateless sessions with short-lived tokens; salted password and OTP hashes. |
| Email | **Nodemailer (SMTP)** | Provider-agnostic delivery for OTP and notifications. |
| Images | **Cloudinary + multer + file-type** | Offloads storage and delivery; uploads verified by file signature. |
| AI | **Groq LLM API** | Fast, low-cost drafting of complaint emails. Only complaint text, shop name and owner name are sent. |
| Security | **Helmet, CORS allow-list, express-rate-limit** | Defence in depth at the HTTP edge. |
| Logging | **pino + pino-http** | Fast structured JSON logs. |
| Background work | **DB-backed outbox and interval workers** | Durable retries without operating Redis or a broker. |
| Payments | **UPI QR (manual verification)** | Zero gateway fees and no merchant onboarding; shop verifies in its own UPI app. |
 
---
 
## 4. System architecture
 
A three-tier client-server design. Background work runs inside the API process as interval-based workers backed by database tables.
 
```mermaid
flowchart LR
  subgraph Users
    C[Customer]
    O[Owner / Co-owner / Shop staff]
    A[Administrator]
  end
 
  subgraph FE["Frontend (React 19 + Vite)"]
    R[React Router<br/>role-based layouts]
    H[Hooks: useAuth, useOwnerStore, useLiveWait]
    AX[Axios client<br/>JWT + SSE stream]
  end
 
  subgraph BE["Backend (Node.js + Express 5)"]
    MW[Middleware: Helmet, CORS, rate limit,<br/>JWT auth, role/permission, Zod]
    RT[Routes /api/* + Controllers]
    SV[Services: booking state machine, queue capacity,<br/>closure, suspension, offers, mail, Groq]
    WK[Background workers:<br/>mail outbox, scheduled queue, suspension watcher]
  end
 
  subgraph DATA["Data and external services"]
    DB[(MySQL 8)]
    CL[Cloudinary<br/>photos, UPI QR]
    SM[SMTP<br/>OTP and notifications]
    GQ[Groq LLM<br/>complaint drafts]
  end
 
  C & O & A --> R --> H --> AX -->|HTTPS REST / JSON| MW --> RT --> SV
  SV --> DB
  WK --> DB
  SV --> CL
  WK --> SM
  SV -.-> GQ
```
 
> Diagram images are also available in [`docs/`](docs/) if you add them (architecture and workflow PNGs).
 
---
 
## 5. Core workflow
 
```mermaid
flowchart TD
  A[Customer logs in<br/>email OTP / password] --> B[Select shop, services, barber,<br/>date/time and beneficiary]
  B --> C["POST /payment-quote<br/>server validates shop, offers, queue capacity<br/>returns price"]
  C --> D["Customer pays via shop UPI QR<br/>submits reference: POST /payment-submit"]
  D --> E[Booking saved<br/>status = payment_submitted]
  E --> F{Shop verifies payment<br/>in its UPI app}
  F -- received --> G["accept: re-check capacity<br/>status = accepted<br/>queue = Waiting / Scheduled"]
  F -- not found --> H["decline<br/>status = rejected"]
  G --> I[Audit log + in-app notification<br/>email queued in mail_outbox]
  H --> I
  I --> J[Customer is pushed live updates over SSE: position, status, ETA]
  J --> K[Shop advances: Your Turn, In Service, Completed]
  K --> L[Customer reviews visit or files complaint]
```
 
### State machines
 
Illegal transitions are rejected centrally (`services/bookingStateMachine.js`).
 
```mermaid
stateDiagram-v2
  [*] --> payment_submitted
  payment_submitted --> accepted
  payment_submitted --> rejected
  payment_submitted --> cancelled
  payment_submitted --> failed
```
 
Queue statuses: `Waiting`, `Your Turn`, `In Service`, `Scheduled`, `Prebooked`, `Emergency Closed`, `Completed`, `Skipped`, `No Show`, `Cancelled`.
 
---
 
## 6. Engineering highlights
 
| Area | What is implemented |
|---|---|
| **Concurrency safety** | Queue capacity is checked inside a transaction with `SELECT ... FOR UPDATE` on the barber row, so two simultaneous bookings cannot overbook. Capacity is re-checked again on accept. |
| **Idempotency** | A `request_hash` on payment submission prevents duplicate bookings from double-taps or retries. |
| **Explicit state machines** | Booking and queue statuses use transition tables. Adding a status is a data change, not a logic rewrite. |
| **Durable async email** | Emails are written to `mail_outbox` (inside the caller's transaction when needed) and sent by a worker: batch of 20, polled every 10 s, up to 5 attempts, with a lease so rows are not double-sent. OTP mail is sent in memory and never stored in plain text. |
| **Fair scheduling** | Walk-in bookings are limited by scheduled slots; scheduled customers are promoted into the queue automatically. |
| **Auditability** | Key actions are written to `audit_logs`. |
| **Operational hygiene** | Fail-fast environment validation, graceful shutdown (HTTP server, workers, DB pool), structured logging, health endpoint at `/api/health`. |
| **Self-applying schema** | `database/schema.sql` is safe to re-run and applied on startup. |
 
### SOLID and practices in code
 
| Principle | Where |
|---|---|
| **Single responsibility** | Routes, controllers, services, models and middleware are separate; each service has one job (`queueCapacityService`, `bookingStateMachine`, `auditLogService`, `mailService`). |
| **Open / closed** | Status transitions are `Map`s; offers live in separate modules (`bogoOffer`, `happyHour`, `offerEligibility`, `offerDiscount`); `validate()` accepts any Zod schema. |
| **Liskov substitution** | `AppError` variants (`notFound`, `conflict`, ...) are handled uniformly by one error handler. |
| **Interface segregation** | Small focused modules and hooks (`useAuth`, `useLiveWait`, `requireRole`). |
| **Dependency inversion** | Services take `db` / `connection` and `env` as parameters, so they are easy to mock in tests. |
 
---
 
## 7. Security
 
- **HTTP hardening:** Helmet headers; CORS allow-list from `CLIENT_URL` (wildcards refused in production).
- **Rate limiting:** 300 requests/min on the API, 10/min on login, 5/min on OTP.
- **Authentication:** JWT with **20-minute** expiry. On **every request** the account status is re-checked in the database, so suspended users and shops lose access immediately.
- **Credentials:** passwords hashed with bcrypt (cost 12); OTPs stored only as bcrypt hashes with expiry; OTP can be disabled or hidden outside development (`ALLOW_DEV_OTP` is rejected unless `NODE_ENV=development`).
- **Authorization:** role guards (`customer`, `owner`, `admin`, `shop`, `co_owner`) plus per-shop, per-permission checks for co-owners.
- **SQL injection:** parameterised queries throughout.
- **Uploads:** file signature (magic-byte) verification before sending to Cloudinary.
- **Secrets:** all credentials via environment variables; `.env` is git-ignored; Cloudinary secrets are server-side only.
- **Data minimisation for AI:** only complaint text, shop name and owner name leave the system.
 
---
 
## 8. Validation
 
- **Request validation:** one `validate()` middleware applies **Zod** schemas to `body`, `query` and `params` (email, phone, OTP, date, time, UPI ID, ratings, complaints, payment quotes, suspension and messaging inputs).
- **Server-side pricing:** the quote is recomputed on the server; client totals are ignored.
- **Business rules:** state machines block illegal transitions; queue limits must be positive integers; offers are checked for eligibility and usage.
- **Database constraints:** `UNIQUE`, foreign keys with explicit `ON DELETE` rules, and `CHECK` constraints (MySQL 8.0.16+).
- **Frontend validators:** mirrored input checks for instant feedback (never relied upon for security).
 
---
 
## 9. Performance and query optimization
 
| Technique | Detail |
|---|---|
| **Bulk inserts** | Photos, services, barbers and barber-service links use a single `INSERT ... VALUES ?` instead of per-row loops. Mail outbox rows are batched too. |
| **Composite indexes** | e.g. `(shop_id, barber_id, status, queue_status)` for queue lookups, `(status, active, name)` for shop listing, `(shop_id, created_at DESC)` for reviews, `(shop_id, status, starts_at, ends_at)` for schemes. |
| **Single aggregate query** | Capacity uses one `SUM(CASE ...)` for committed and reserved counts instead of multiple `COUNT` queries. |
| **Parallelism** | Independent queries and bcrypt hashes run via `Promise.all` (for example the profile page loads four lists concurrently). |
| **Off the request path** | SMTP latency never blocks an API call: emails go through the outbox worker. |
| **Idempotent writes** | `INSERT IGNORE` and `ON DUPLICATE KEY UPDATE` where repeated writes are expected. |
| **Lean reads** | Column-specific `SELECT` and `LIMIT 1` for lookups. |
 
Real-time delivery and the shop-list cache are described in section 9.1 below.

### 9.1 Real-time updates (Server-Sent Events) and caching

**How live updates work.** The old 8 s / 4 s polling loops were replaced by one SSE stream per browser tab.

1. After sign-in the browser calls `POST /api/events/ticket` (normal `Authorization: Bearer`) and receives a 30-second, single-use ticket. `EventSource` cannot send headers, and the real token must not sit in a URL.
2. It opens `GET /api/events/stream?ticket=...` (`text/event-stream`). The server re-checks that the account is still active, then registers the connection under `user:<id>`, `shop:<id>` and `role:customer` keys.
3. When data changes, the server publishes a tiny signal such as `{"topics":["bookings","notifications"]}` to exactly the people involved (the booking's customer, the shop's staff and owner, and the customers queueing at that shop).
4. The browser re-reads only the affected data through the **same REST endpoints as before**, so permission checks, redaction and response shapes are unchanged.

| Topic | Meaning | Re-read by the browser |
|---|---|---|
| `bookings` | booking list or queue changed | `/bookings/mine` or `/pending`, plus `/bookings/queue` |
| `notifications` | in-app notifications changed | `/notifications/mine` |
| `serviceEdits` | a service-edit request was made or answered | `/bookings/service-edits/mine` or `/pending` |
| `shops` | the public shop list changed | `/shops` (ETag, so usually a 304) |

Publishing happens **after the database commit** (route-level `emitAfter` middleware, or right after `commit()` in services and background workers), so a browser never re-reads data that is not visible yet.

**Reliability.** Bursts are coalesced (50 ms). The server pings every 20 s and the client treats 60 s of silence as a dead link. The client reconnects with exponential backoff plus jitter and re-reads everything on every (re)connect, so nothing is lost while offline. Hidden tabs do not fetch; they catch up when visible again. A stream ends when the sign-in expires, so an idle tab still discovers an expired session. Open streams are closed on graceful shutdown.

**Caching.** `GET /api/shops` (identical for every visitor, ~10 queries to build) is built once and shared: in-memory cache with a 30 s TTL (`SHOP_LIST_CACHE_TTL_MS`), explicit invalidation on every shop/service/barber/closure/review/suspension change, one shared in-flight build, and a strong `ETag` so unchanged lists answer `304`. Everything else under `/api` is sent with `Cache-Control: no-store`, because it is per-user data.

Scaling note: the hub lives in the API process. For several instances, publish through Redis pub/sub (or Postgres `LISTEN/NOTIFY`) instead of calling the hub directly. Only `services/realtimeHub.js` would change.
 
---
 
## 10. Project structure
 
```text
.
├── backend/
│   ├── src/
│   │   ├── config/         DB pool, mail, auth security, CORS, migrations, schema bootstrap
│   │   ├── controllers/    Request handlers per domain (shops, bookings, payments, admin, ...)
│   │   ├── middleware/     auth, role/permission, validate (Zod), rate limit, error handler
│   │   ├── models/         Data access for authentication and bookings
│   │   ├── routes/         Express routers mounted under /api
│   │   ├── schemas/        Zod schemas
│   │   ├── services/       State machine, queue capacity, scheduling, closures, suspension,
│   │   │                   offers, mail outbox, audit log, Groq
│   │   ├── utils/          AppError, money, time, offers, logger, validators
│   │   └── server.js       App bootstrap, workers, graceful shutdown
│   └── test/               Node.js test suite (17 files)
├── frontend/
│   └── src/
│       ├── components/     Shared and shop-operation components
│       ├── hooks/          useAuth, useOwnerStore, useLiveWait
│       ├── layouts/        Public, Customer, Owner, Shop, Admin
│       ├── pages/          Screens grouped by role
│       ├── services/       Axios API client, upload client
│       └── utils/          ETA, time, validators, permissions
├── database/schema.sql     Consolidated, re-runnable MySQL schema
├── docs/SRS.md             Software Requirements Specification
└── START.bat               One-click dev start (Windows)
```
 
---
 
## 11. Database
 
MySQL 8, **25 tables** created by `database/schema.sql` (safe to re-run).
 
| Group | Tables |
|---|---|
| Identity and access | `users`, `otp_codes`, `shop_co_owners`, `customers` |
| Shops | `shops`, `shop_photos`, `services`, `barbers`, `barber_services`, `service_unavailability` |
| Booking and queue | `payment_bookings`, `queue_entries`, `booking_service_edits`, `payments`, `refunds` |
| Offers | `schemes` |
| Feedback and support | `booking_reviews`, `reviews`, `complaints` |
| Operations | `emergency_closures`, `emergency_closure_notifications`, `mail_outbox`, `notifications`, `admin_messages`, `audit_logs` |
 
`payment_bookings` is the heart of the system: it carries booking status, queue status, barber, date, `request_hash` and offer reference, with composite indexes for queue, scheduling and customer lookups.
 
---
 
## 12. API overview
 
All routes live under `/api` (78 endpoints). Health check: `GET /api/health`.
 
| Prefix | Purpose |
|---|---|
| `/api/auth` | OTP request/verify, password login, shop and co-owner login, reset |
| `/api/shops` | Public listing, shop CRUD, services, barbers, co-owners, closures, unavailability |
| `/api/bookings` | Quote, payment submit, my bookings, accept/decline, queue actions, service edits, refunds |
| `/api/schemes` | Offers per shop and management |
| `/api/reviews` | Create and list reviews |
| `/api/complaints` | Create, route and update complaints |
| `/api/profile` | Profile and recent activity |
| `/api/notifications` | In-app notifications |
| `/api/events` | Real-time channel: `POST /ticket` (Bearer) then `GET /stream?ticket=` (Server-Sent Events) |
| `/api/uploads` | Validated image uploads |
| `/api/admin` | Overview, shops, payments, refunds, reviews, customers, audit logs, messages |
 
Errors use a consistent JSON shape through a central error handler (`AppError` with codes such as `QUEUE_FULL`, `INVALID_BOOKING_TRANSITION`).
 
---
 
## 13. Getting started
 
### Prerequisites
 
- Node.js **20.19+** or **22.12+** and npm
- MySQL **8.0.16+**
- SMTP credentials (for example a Gmail app password) for OTP and notifications
- Optional: Cloudinary account (uploads), Groq API key (AI complaint drafts)
 
### 1. Clone
 
```bash
git clone <your-repository-url>
cd Barber-Queue-Management-System
```
 
### 2. Backend
 
```bash
cd backend
cp .env.example .env        # then fill in values (see section 14)
npm install
npm run dev                 # API on http://localhost:4000
```
 
The schema in `database/schema.sql` is applied automatically on start. You can also run it manually in MySQL Workbench or the `mysql` CLI. Verify with:
 
```bash
curl http://localhost:4000/api/health      # {"ok":true}
```
 
### 3. Frontend
 
```bash
cd frontend
cp .env.example .env        # VITE_API_URL=/api works with the Vite proxy
npm install
npm run dev                 # http://localhost:5173
```
 
### Windows shortcut
 
Double-click `START.bat` to install and start both servers in separate windows.
 
### Scripts
 
| Where | Command | What it does |
|---|---|---|
| backend | `npm run dev` | Start API with `--watch` |
| backend | `npm start` | Start API |
| backend | `npm test` | Run the Node.js test suite |
| backend | `npm run build` | Syntax check (`node --check`) |
| backend | `npm run migrate` | Run migrations |
| frontend | `npm run dev` | Vite dev server with `/api` proxy |
| frontend | `npm run build` | Production build |
| frontend | `npm run lint` | oxlint |
 
---
 
## 14. Environment variables
 
### `backend/.env`
 
| Variable | Required | Description |
|---|:---:|---|
| `PORT` | no | API port (default `4000`) |
| `CLIENT_URL` | yes | Allowed frontend origin(s), comma-separated. No `*` in production. |
| `JWT_SECRET` | **yes** | Long random secret; the server refuses to start without it. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | yes | MySQL connection |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_APP_PASSWORD`, `EMAIL_FROM` | yes | SMTP for OTP and notifications |
| `ADMIN_EMAIL` | yes | Administrator account email |
| `OTP_TTL_MINUTES` | no | OTP validity (default `5`) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | for uploads | Server-side only |
| `GROQ_API_KEY`, `GROQ_MODEL` | no | AI complaint drafts. Without a key, a plain template is used. |
| `ALLOW_DEV_OTP` | no | Dev-only OTP logging fallback. Rejected unless `NODE_ENV=development`. |
 
### `frontend/.env`
 
| Variable | Description |
|---|---|
| `VITE_API_URL` | API base URL. `/api` works with the included Vite proxy. |
 
> Never commit `.env` files. Never put secrets in `frontend/.env`.
 
---
 
## 15. Testing
 
The backend ships with **17 test files** (92 tests) using the built-in Node.js test runner, covering the state machine, queue capacity and outbox, scheduled queue, closures, offers (BOGO, happy hour, eligibility, discount), payments, mail and AI, security, validation and error handling, and server bootstrap.
 
```bash
cd backend
JWT_SECRET=any-test-secret npm test        # Linux / macOS
$env:JWT_SECRET="any-test-secret"; npm test   # PowerShell
```
 
`JWT_SECRET` must be set (or present in `.env`) because the bootstrap and security tests start the app.
 
---
 
## 16. Design decisions and trade-offs
 
| Decision | Reason | Trade-off |
|---|---|---|
| **UPI QR with manual shop verification** instead of a payment gateway | No fees, no merchant onboarding, works for small shops today | Not automatic; shop must confirm each payment |
| **Server-Sent Events** instead of polling or WebSockets | One-way push is all the queue needs; plain HTTP, proxy-friendly, built-in browser reconnect; near-instant updates and far fewer requests than polling | Open connections per user; the in-memory hub assumes one API instance (use Redis pub/sub to scale out) |
| **DB outbox and interval workers** instead of Redis/BullMQ | Durable, transactional with the booking, one less service to run | Polling latency; not horizontally leader-elected |
| **Row locks in MySQL** for capacity | Strong correctness for overbooking | Contention under extreme load on one barber |
| **Accepted-only queue** | Queue reflects verified, paid demand | One extra step for the shop |
| **Auth status re-check per request** | Instant revocation of suspended accounts | One lookup per request (a short-TTL cache is the planned fix) |
 
---
 
## 17. Known limitations and roadmap
 
**Current limitations**
- Payments are not verified automatically; the shop confirms them.
- Real-time events use an in-memory SSE hub, so they assume a single API instance (see section 9.1).
- The access token is kept in `sessionStorage`.
- Background workers run inside the API process (single-instance assumption).
- `jobs/emergencyClosureQueue.js` is a legacy BullMQ file; the live path uses the DB outbox.
 
**Roadmap**
- [x] Realtime updates via SSE (replaced client polling)
- [ ] Redis pub/sub behind the SSE hub for multi-instance deployments
- [ ] UPI gateway with webhook-based auto-verification
- [ ] Refresh tokens with `httpOnly` cookies
- [ ] Redis caching for auth state, shop listing and live queue (see [`CACHING_README.md`](CACHING_README.md)), plus Redis-backed rate limits
- [ ] Learned service-duration model for smarter ETA
- [ ] SMS / WhatsApp / push notifications and a PWA
- [ ] Docker, CI/CD and load tests
 
---
 
## 18. Team
 
| # | Name |
|---|---|
| 1 | Nihal Rahangdale |
| 2 | Durgaprasad Girepunje |
| 3 | Pranusha Birhade |
| 4 | Aditi Avhad |
 
For the full requirements, roles and system boundaries, see the [Software Requirements Specification](docs/SRS.md).
 
---
 
## 19. License
 
Educational project. All rights reserved by the authors unless a `LICENSE` file states otherwise.
 
