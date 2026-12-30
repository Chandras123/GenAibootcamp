# TriNet AI WSE Termination Platform — Implementation Checklist (`todo.md`)

> **Strategy: Contract-First + Backend Foundation First, then Parallel Tracks (Backend & Frontend Together)**
>
> **Do we start with Backend or Frontend?**
> 1. **Start with Contracts (Phase 0)** — Lock the data shapes, API routes, pipeline stages, and status rules first (1 short session).
> 2. **Build Backend Foundation Next (Phase 1)** — Stand up Postgres, the GraphQL Data Facade, LLM Gateway, and API Gateway DB/CRUD skeleton first so real schemas and data exist.
> 3. **Run Frontend & AI Orchestration in Parallel (Phases 2–4)** — Once API contracts & read endpoints are ready, build the **Frontend UI** (initially against mocked/seeded API responses) at the exact same time as **MCP Server + Agent Service + Workflow/HITL**.
> 4. **Integrate & Verify End-to-End (Phases 5–6)** — Connect all 6 services live, disable local fallbacks, and verify the client's acceptance scenarios.

---

## Core Client Brief Non-Negotiables (Keep Checked Across Every Phase)

- [ ] **Prepare-Only / Non-Posting Guardrail:** Agents and APIs **never** post payroll funds to PeopleSoft or auto-approve any order. Exports carry `X-TriNet-Posting-Mode: READ_ONLY_NON_POSTING`.
- [ ] **Deterministic Math & Legal Rules:** All wages, PTO payouts, garnishments, taxes, net pay, and state deadlines are calculated strictly in Python `Decimal` rules—**never** by an LLM.
- [ ] **LLM Narrative-Only + PII Redaction:** LLMs only generate human-readable summaries/explanations, with SSN/email/phone redaction before prompt logging/tracing.
- [ ] **Two Human-in-the-Loop (HITL) Gates:**
  - **HITL #1:** Exception resolution (`Accept` / `Decline`) requires a mandatory analyst rationale and triggers targeted rerun of affected downstream stages (`Revert Decision` allowed before final approval; blocked once `Review Completed`).
  - **HITL #2:** Final `Mark as Reviewed` (single or bulk) is blocked while any order is `Action Required`.
- [ ] **Append-Only Audit Trail & Idempotency:** Every AI step, rerun, exception decision, reopen, approval, and export logs an immutable `AuditEvent`; duplicate `/process` requests with the same `idempotency_key` do not create duplicate runs.

---

## Phase 0 — Monorepo Setup & Contract Freeze *(Start Here First)*

- [ ] **0.1 Repo & Environment Scaffolding**
  - [ ] Create monorepo directory layout under `services/` (`frontend`, `api-gateway`, `agent-service`, `mcp-server`, `graphql-service`, `llm-gateway`).
  - [ ] Pin runtime versions (`.python-version` = `3.12`, `.nvmrc` = `22`).
  - [ ] Create single root `.env.example` covering Postgres, LiteLLM, service URLs, and CORS origins.
  - [ ] Create `docker-compose.yml` skeleton with service names, ports (`3000`/`5173`, `8000`, `8001`, `8002`, `8003`, `4000`, `5432`, `5433`), and `/health` healthchecks.
- [ ] **0.2 Freeze Canonical Contracts (Unblocks Parallel Backend & Frontend Work)**
  - [ ] Freeze `UnifiedCaseContext` models (`SalesforceOrderRecord`, `HRPassportEmployeeRecord`, `HRProdPayrollRecord`, `LegalStateRule`).
  - [ ] Freeze 5 pipeline stage IDs & order: `so_validation` → `compliance` → `payroll_calculation` → `execution` → `output_validation`.
  - [ ] Freeze `ServiceOrder` lifecycle statuses (`Pending`, `In Progress`, `Action Required`, `Approval Pending`, `Review Completed`) and error response envelope (`{"error": {"code", "message", "details"}}`).
  - [ ] Freeze `/api/v1` REST + SSE endpoint contracts and TypeScript interfaces (`src/types/trinet.ts`).

---

## Phase 1 — Infrastructure, Databases & Leaf Backend Services *(Backend First)*

### 1A. Databases (`db` & `litellm-db`)
- [ ] **1.1** Boot PostgreSQL 16 (`db:5432` for `app_db` and `litellm-db:5433` for `litellm_db`) via Docker Compose with healthchecks and persistent volumes.

### 1B. GraphQL Data Facade (`services/graphql-service`, Port `8001`)
- [ ] **1.2** Define canonical Pydantic adapter models (`app/adapters/models.py`).
- [ ] **1.3** Implement state labor-law reference rules (`app/adapters/legal_rules.py` — involuntary/voluntary final-pay deadlines, PTO payout rules, statutory citations).
- [ ] **1.4** Implement realistic mock source datasets (`app/adapters/mock_data.py` — Salesforce, HR Passport, HR Prod / PeopleSoft covering standard & exception scenarios like `SO-34771230`, `SO-34771231`, `SO-34771205`, `SO-34771155`).
- [ ] **1.5** Implement `DataFacade` (`app/adapters/facade.py`) merging all 4 sources into `UnifiedCaseContext`.
- [ ] **1.6** Expose Strawberry GraphQL endpoint (`/graphql`: `caseContext`, `serviceOrders`, `legalRule`, `supportedStates`), `/api/v1/specs`, and `/health`.
- [ ] **1.7** Add pytest tests (`tests/test_graphql.py`).

### 1C. LLM Gateway (`services/llm-gateway`, Port `4000`) *(Parallel with 1B)*
- [ ] **1.8** Configure LiteLLM proxy (`litellm_config.yaml`) mapping `trinet-narrator-v1` to Claude (`ANTHROPIC_API_KEY`), Langfuse callbacks, and `litellm-db` cost tracking.
- [ ] **1.9** Implement local/offline mock gateway (`app/main.py`: `/health`, `/health/liveliness`, `/v1/generate`, `/v1/langwatch/traces`) with regex PII redaction (SSN, email, phone).
- [ ] **1.10** Add pytest tests (`tests/test_llmgateway.py`).

### 1D. API Gateway Foundation & Persistence (`services/api-gateway`, Port `8000`) *(Parallel with 1B & 1C)*
- [ ] **1.11** Set up FastAPI app (`app/main.py`), `Settings` (`app/core/config.py`), CORS middleware, and uniform exception handlers (`app/core/exceptions.py`).
- [ ] **1.12** Implement SQLAlchemy base/session (`app/db/base.py`, `app/db/session.py`) and all 10 DB models (`app/db/models/__init__.py`):
  `ServiceOrder`, `WorkflowRun`, `WorkflowCheckpoint`, `WorkflowStep`, `ExceptionFlag`, `PayrollCalculation`, `AgentTrace`, `AuditEvent`, `ExportRecord`, `ExternalCaseRecord`.
- [ ] **1.13** Implement DB initialization & demo seeding (`app/db/init_db.py`, `app/db/seed.py`) + append-only `audit_service.py` (idempotent `event_key`).
- [ ] **1.14** Implement read & CRUD endpoints (`health`, `calculator`, `service_orders` CRUD/filter/paginate/ask-ai, `dashboard`, `analytics`, `audit`, `settings` & `/preferences`, `export` JSON/DOCX/PDF).

---

## Phase 2 — MCP Tool Server & Deterministic Rules Engine *(Parallel Tracks)*

### 2A. Read-Only MCP Tool Server (`services/mcp-server`, Port `8002`)
- [ ] **2.1** Build `graphql_client.py` querying `graphql-service:8001/graphql`.
- [ ] **2.2** Expose `/health`, `/tools`, and `/tools/call` enforcing read-only tools: `get_case_context`, `get_legal_rule`, `list_service_orders`.
- [ ] **2.3** Add pytest tests (`tests/test_mcp.py`).

### 2B. Deterministic Business Rules (`services/agent-service/app/rules/`) *(No network dependencies)*
- [ ] **2.4** `validation.py` — `validate_termination_order()` (missing/invalid fields, duplicate SOs, active LOA checks).
- [ ] **2.5** `statutory.py` — `evaluate_statutory_compliance()` (state final-pay deadlines, mandatory PTO payout checks, active wage garnishment rules).
- [ ] **2.6** `payroll.py` — `calculate_final_pay()` (exact `Decimal` regular pay, PTO payout, pre/post-tax deductions, garnishment withholding, tax estimates, net pay, mismatch detection).
- [ ] **2.7** Add unit tests (`test_rules.py`) verifying every state rule and edge case.

---

## Phase 3 — Frontend UI Implementation *(Can Start Alongside Phase 2 Once Phase 1D Contracts/Endpoints Exist)*

- [ ] **3.1 Shell, Theme & Routing**
  - [ ] Set up Vite + React + TypeScript + MUI theme (`src/theme/theme.ts`), router (`src/routes/AppRoutes.tsx`), and Axios client (`src/api/axiosClient.ts`, `src/api/trinetApi.ts`).
  - [ ] Build `MainLayout.tsx` (sticky top `AppBar`, collapsible left navigation, global SO search autocomplete, notifications popover, Ask AI slide-over panel with dimmed backdrop + context bar).
- [ ] **3.2 Core Termination Console Pages**
  - [ ] `DashboardPage.tsx` — KPI summary cards, AI insights cards, multi-filter bar, sortable/paginated table + `KanbanBoard.tsx` toggle, bulk approve, New Service Order modal.
  - [ ] `ServiceOrderDetailPage.tsx` — 5-stage pipeline stepper, step-by-step agent evidence, payroll calculation breakdown, HITL #1 `Accept`/`Decline` modal with mandatory rationale, `Revert Decision`, HITL #2 `Mark as Reviewed`, and `JSON` / `DOCX` / `PDF` export buttons.
- [ ] **3.3 Observability, Governance & Utility Pages**
  - [ ] `AgentActivityPage.tsx` — Interactive agent network diagram, fleet KPIs, trace feed, live SSE stream (`/api/v1/fleet/stream`).
  - [ ] `AnalyticsPage.tsx` — Operational SLA, confidence, and exception trend charts (Recharts).
  - [ ] `AuditLogPage.tsx` — Searchable/filterable immutable audit event history.
  - [ ] `SettingsPage.tsx` — Notification/automation toggles (`PUT /settings/preferences`), integration cards, LLM & statutory rule metadata.
  - [ ] `HomePage.tsx` (`/system-status`), `CalculatorPage.tsx` (`/calculator`), and `NotFoundPage.tsx`.
- [ ] **3.4 Frontend Verification**
  - [ ] Write Vitest + React Testing Library tests (`src/test/App.test.tsx`) covering every screen and HITL interaction.
  - [ ] Verify `npm test`, `npm run typecheck`, and `npm run build`.

---

## Phase 4 — Multi-Agent Orchestration & HITL Workflow Engine

### 4A. Multi-Agent Service (`services/agent-service`, Port `8003`)
- [ ] **4.1** Implement `mcp_client.py` (fetch context via MCP) and `llm_gateway_client.py` (call `llm-gateway` with `trace_id`/`so_number` context propagation + offline fallback).
- [ ] **4.2** Implement `BaseAgent`, `SupervisorAgent`, and the 5 specialist stage agents in order:
  1. `SOValidationAgent` (`so_validation`)
  2. `ComplianceAgent` (`compliance`)
  3. `PayrollCalculationAgent` (`payroll_calculation`)
  4. `ExecutionAgent` (`execution` — prepares non-posting payment package)
  5. `OutputValidatorAgent` (`output_validation` — final confidence & audit verification)
- [ ] **4.3** Expose `/health`, `/v1/agents`, and `/v1/orchestrate/stage` supporting `prior_outputs` and `resolved_decisions` for targeted reruns.
- [ ] **4.4** Add pytest tests (`tests/test_agents.py`).

### 4B. Gateway Workflow Orchestrator, SSE & HITL (`services/api-gateway`)
- [ ] **4.5** Implement `agent_client.py` calling `agent-service:8003/v1/orchestrate/stage`.
- [ ] **4.6** Implement `workflow_service.py`: checkpoint persistence (`WorkflowCheckpoint`), pausing into `Action Required` on open flags, idempotency checks, and targeted stage reruns.
- [ ] **4.7** Implement `exception_service.py` + `routes/exceptions.py`:
  - `POST /exceptions/{flag_id}/resolve` (HITL #1: `accept`/`decline` + mandatory rationale + rerun affected stages).
  - `POST /exceptions/{flag_id}/reopen` (`Revert Decision` + mandatory rationale + append-only `exception_reopened`; block if `Review Completed`).
- [ ] **4.8** Implement `approval_service.py` + `routes/service_orders.py`:
  - `POST /service-orders/{id}/approve` (HITL #2: block if `Action Required`).
  - `POST /service-orders/bulk-approve`.
- [ ] **4.9** Implement `FleetEventBus` (`app/core/events.py`) and `GET /api/v1/fleet/stream` (SSE) + `GET /api/v1/fleet`.

---

## Phase 5 — Full-Stack Integration & Dockerization

- [ ] **5.1** Add `Dockerfile` and `.dockerignore` for every service (`frontend` with `nginx.conf`, plus the 5 Python services).
- [ ] **5.2** Verify full Docker Compose boot (`docker compose up --build`) with `AGENTS_FALLBACK_LOCAL=false` in `api-gateway` so all calls traverse:
  `frontend` → `api-gateway` → `agent-service` → `mcp-server` → `graphql-service` & `llm-gateway`.
- [ ] **5.3** Verify live SSE updates in the browser (`AgentActivityPage` & `ServiceOrderDetailPage`), Ask AI drawer, and `JSON` / `DOCX` / `PDF` downloads.

---

## Phase 6 — Client Acceptance & Final Verification

- [ ] **6.1 Service Unit & Integration Tests**
  - [ ] `services/graphql-service`: `pytest` passes
  - [ ] `services/mcp-server`: `pytest` passes
  - [ ] `services/llm-gateway`: `pytest` passes
  - [ ] `services/agent-service`: `pytest` passes
  - [ ] `services/api-gateway`: `pytest` passes (including `test_platform_e2e.py`)
  - [ ] `services/frontend`: `npm test && npm run typecheck && npm run build` passes
- [ ] **6.2 Client Brief End-to-End Acceptance Scenarios**
  - [ ] **Scenario 1 — Standard Termination (`SO-34771230` — Noah Patel, WA, Voluntary):** Run AI → passes all 5 stages (`Approval Pending`) → **Mark as Reviewed** (`Review Completed`) → Export **JSON / DOC / PDF** (verify `READ_ONLY_NON_POSTING` header & disclaimer).
  - [ ] **Scenario 2 — Exception Termination (`SO-34771231` — Sofia Ramirez, CA, Involuntary):** Run AI → pauses at **Action Required** (`Net Pay Mismatch`) → verify approval is blocked → **Accept & Confirm** / **Decline** with mandatory rationale → affected agents rerun → `Approval Pending` → **Mark as Reviewed** → Export.
  - [ ] **Scenario 3 — Revert Accidental Decision (`SO-34771155`):** Resolve flag → click **Revert Decision** with mandatory rationale before final approval → logs append-only `exception_reopened` → recalculates back to **Action Required**; verify revert is blocked once `Review Completed`.
  - [ ] **Scenario 4 — Dynamic Case Creation & Bulk Approval:** Create a new SO from UI (`POST /service-orders`), run AI, resolve/approve, and verify bulk approval across multiple `Approval Pending` cases.
- [ ] **6.3 CI/CD & Clean Repo Check**
  - [ ] Ensure `.env` files are gitignored and `.env.example` documents every required environment variable.
  - [ ] Verify lint, typecheck, test, security, and Docker build pipeline passes cleanly.
