# WinterOps — All-India AI Emergency Management & Decision-Support

**WinterOps** is an AI-assisted emergency management, coordination, and citizen-support platform built to help authorities, field volunteers, and citizens respond proactively to severe winter weather emergencies (cold waves, dense fog, winter storms) across all **36 Indian States and Union Territories**.

> [!IMPORTANT]
> **Human-in-the-Loop Guardrail:** WinterOps operates strictly as a decision-support and coordination system. Every AI-generated response plan remains in `AWAITING_APPROVAL` until reviewed and explicitly approved by an authorized **Admin** commander. Resource quantities are always computed by a **deterministic solver**—never LLM arithmetic.

---

## Key Capabilities

1. **Role-Based Access Control (RBAC) & 3 Login Portals**
   - **Admin (`admin` / `admin123`)**: Full command access across all 36 States/UTs, resource management, AI response plan **Approve / Reject / Cleanup**, demo reset, and triage of **chatbot-escalated citizen emergencies**.
   - **Volunteer (`volunteer` / `volunteer123`)**: Hazard tracking, live weather monitoring, field report & stock updates, and the **Open-Source OSRM Relief Route Finder** (modifiable `From` / `To` locations, browser GPS, visual Leaflet route polyline + start/end markers, and turn-by-turn text directions).
   - **Citizen / Normal User (Name + Contact + Live Location / GPS)**: Dedicated portal displaying live Open-Meteo weather for their exact location, active regional alerts, curated **Currents API** local news, and a **weather-aware AI chatbot** that automatically escalates critical distress issues to the Admin incident queue.
2. **Multilingual Support (i18n)**
   - **Frontend (`react-i18next`)**: Instant UI language switching across **English**, **Hindi (`हिन्दी`)**, **Bengali (`বাংলা`)**, **Telugu (`తెలుగు`)**, and **Tamil (`தமிழ்`)**.
   - **Backend Outbound SNS/SMS Translation**: Automatically translates approved plan alerts into the target district's regional language (Hindi, Bengali, Telugu, Tamil, Marathi, Gujarati, Punjabi, Kannada, Malayalam, Odia, Assamese, or English).
3. **All-India 36 States & UTs + Strands Agents Pipeline**
   - Lazy state/UT hydration with Open-Meteo live telemetry, dynamic district lookup, Currents API winter crisis news signals, and a 4-agent sequential pipeline audited by the Central Supervisor Agent.
4. **Free Open-Source Map & Routing (No Key Required)**
   - **Leaflet + OpenStreetMap** tiles for geospatial visualization and **OSRM (`router.project-osrm.org`)** for driving route optimization with a deterministic Haversine fallback.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite + Tailwind v4 + Leaflet + react-i18next)"]
        Login["3-Role Login (Admin · Volunteer · Citizen)"]
        AdminUI["Admin Command Center (6 Views + HITL Approval)"]
        VolUI["Volunteer Ops + OSRM Visual & Text Route Finder"]
        UserUI["Citizen Live Portal (Weather · Alerts · Currents News · Chatbot)"]
        Login --> AdminUI
        Login --> VolUI
        Login --> UserUI
    end

    subgraph Triggers["Real-Time Data & Routing"]
        Cron["node-cron (15m + Startup)"] --> OpenMeteo["Open-Meteo Weather & Geocoding (No Key)"]
        Currents["Currents API (Local Crisis News)"]
        OSRM["OSRM Public Routing API (No Key)"]
    end

    subgraph Backend["Node.js + Express + TypeScript + Zod API (:5000)"]
        RBAC["RBAC Auth Middleware (HMAC Bearer Tokens)"]
        API["REST API Gateway (/api/*)"]
        Solver["Deterministic Allocation Solver"]
        Supervisor["Central Supervisor Agent"]
        Chatbot["Weather-Aware Citizen Chatbot + Auto-Escalation"]
        subgraph Pipeline["4-Agent Sequential Pipeline"]
            A1["1. Weather Monitoring"] --> A2["2. Impact Assessment"]
            A2 --> A3["3. Resource Allocation"]
            A3 --> A4["4. Response Planning"]
        end
        RBAC --> API
        API --> Pipeline
        API --> Chatbot
        A3 --> Solver
        Supervisor -.->|Audits 4 Agents| Pipeline
    end

    subgraph Storage["Persistence & Regional Alerting"]
        DB[("SQLite (node:sqlite) / Amazon DynamoDB")]
        Gate{"Admin Approval\n(AWAITING_APPROVAL)"}
        Alerts["Regional Alert Dispatcher\nTranslated SNS/SMS · Nodemailer SMTP · Telegram · Audit Log"]
    end

    Client <-->|REST JSON + Bearer Token| RBAC
    OpenMeteo --> API
    Currents --> API
    OSRM --> API
    API <--> DB
    Pipeline --> Gate
    Gate -->|Approve & Dispatch| Alerts
```

---

## Project Structure

```text
WinterOps/
├── frontend/                  # React 19 + Vite + TypeScript + react-i18next
│   ├── src/
│   │   ├── components/        # Layout (RBAC nav + language switcher), SeverityBadge, StatCard
│   │   ├── context/           # WinterOpsContext (Auth/RBAC, state sync, offline fallback)
│   │   ├── data/              # Baseline seed data
│   │   ├── i18n/              # i18next config & locales (en, hi, bn, te, ta)
│   │   ├── pages/             # LoginPage, DashboardPage, LiveWeatherPage, IncidentMapPage (OSRM),
│   │   │                      # ResourcesPage, ResponsePlansPage, ReportsPage, UserPortalPage
│   │   └── types/             # TypeScript domain & auth models
│   └── package.json
├── backend/                   # Express REST API, SQLite/DynamoDB & Multi-Agent Services
│   ├── src/
│   │   ├── agents/            # Strands Agents SDK model & deterministic tools
│   │   ├── config/            # Zod-validated environment config (env.ts)
│   │   ├── data/              # All-India 36 States/UTs catalog & districts
│   │   ├── db/                # SQLite & DynamoDB repositories + seed initializer
│   │   ├── middleware/        # RBAC Bearer token verification & role guards (rbac.ts)
│   │   ├── routes/            # REST API endpoints (/api/*)
│   │   ├── schemas/           # Zod request validation schemas
│   │   ├── services/          # authService, routingService (OSRM), userChatbotService,
│   │   │                      # alertTranslationService, notificationService, weatherService,
│   │   │                      # currentsService, allocationSolver, supervisorAgent, pipelineService,
│   │   │                      # indiaStateService, llmService, cronService
│   │   └── server.ts
│   ├── tests/                 # 9 test suites (24 unit & API integration tests via node:test)
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

---

## Backend REST API Endpoints

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public | Authenticates `admin`, `volunteer`, or `user` (with location/GPS) and issues Bearer token |
| `GET` | `/api/auth/me` | Authenticated | Returns current authenticated user profile and role |
| `GET` | `/api/health` | Public | Service health and database connectivity check |
| `GET` | `/api/states` | Public | Lists all 36 Indian States and Union Territories |
| `POST` | `/api/states/:stateId/activate` | Public | Lazily hydrates a State/UT with live Open-Meteo weather & Currents news |
| `POST` | `/api/states/:stateId/pipeline` | `admin`, `volunteer` | Runs state-level 4-agent Strands pipeline across all districts |
| `GET` | `/api/routes/optimize` | `admin`, `volunteer` | Computes fastest/safest driving route via OSRM (`fromLat/Lng` or `fromLocation` → `toLat/Lng` or `toLocation`) |
| `GET` | `/api/user/dashboard` | `user`, `admin`, `volunteer` | Live weather, local hazards/alerts, and Currents API news for user's location |
| `POST` | `/api/user/chat` | `user`, `admin`, `volunteer` | Weather-aware citizen chatbot with automatic critical-issue escalation to Admin |
| `GET` / `PATCH` | `/api/resources` | Public GET / `admin`, `volunteer` PATCH | Lists shelters/depots or adjusts stock & occupancy |
| `GET` / `POST` | `/api/incidents` | Public GET / Authenticated POST | Lists field incidents or logs a new ground report |
| `PATCH` | `/api/incidents/:id` | `admin`, `volunteer` | Updates incident triage status (`open` → `assigned` → `resolved`) |
| `POST` | `/api/pipeline/simulate` | `admin`, `volunteer` | Runs the 4-agent pipeline + Central Supervisor Agent audit for a district |
| `GET` | `/api/plans` | Public | Lists all generated `ResponsePlan` records |
| `POST` | `/api/plans/:id/approve` | `admin` | Approves plan, transfers stock, and dispatches regional-language SNS/SMS + Email/Telegram alerts |
| `POST` | `/api/plans/:id/reject` | `admin` | Rejects a pending plan without dispatching resources |
| `DELETE` | `/api/plans/:id` | `admin` | Deletes a plan permanently |
| `GET` | `/api/alerts` | Public | Views dispatched alert delivery logs (including regional SMS translations) |
| `POST` | `/api/reset` | `admin` | Resets database to baseline demo state |

---

## Running Locally

### 1. Configure Backend Environment (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and configure any optional keys:
- **Weather & Routing (Open-Meteo & OSRM):** No API key needed.
- **Crisis News (Currents API):** Set `CURRENTS_API_KEY`.
- **AI Briefings & Chatbot:** Set `GEMINI_API_KEY` and/or `GROK_API_KEY` (falls back to deterministic responses if omitted).
- **Email / Telegram Alerts:** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (Gmail App Password), `ALERT_EMAIL_TO`, and/or `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
- **RBAC:** Set `ENFORCE_AUTH=true` in `backend/.env` to enforce Bearer token checks on protected endpoints.

### 2. Start Backend & Frontend (Windows PowerShell)
**Terminal 1 — Backend (`http://localhost:5000`):**
```powershell
cd backend
npm.cmd install
npm.cmd run dev
```

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

*(On macOS / Linux, use `npm` instead of `npm.cmd`.)*

### 3. Demo Login Credentials
- **Admin:** `admin` / `admin123`
- **Volunteer:** `volunteer` / `volunteer123`
- **Citizen (Normal User):** Enter your name, optional phone/email, and any Indian city/district (or click **GPS**).

### 4. Run Automated Tests & Checks
**Backend:**
```powershell
cd backend
npm.cmd run typecheck
npm.cmd test
```
Runs **24 tests across 9 suites** covering weather thresholds, the deterministic allocation solver, DynamoDB & SQLite repositories, Strands Agents SDK integration, Pan-India state pipelines, multilingual regional SNS/SMS translation, RBAC enforcement, OSRM routing, and chatbot escalation.

**Frontend:**
```powershell
cd frontend
npm.cmd run build
npm.cmd run lint
```
