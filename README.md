# TriNet AI WSE Termination Platform

Monorepo for the TriNet AI WSE Termination Platform containing 6 services under `services/` plus PostgreSQL databases for application data and LiteLLM cost tracking.

## Service Port Mapping

| Service | Path | Port | Description | Health / Entry URL |
| --- | --- | --- | --- | --- |
| `frontend` | `services/frontend/` | `5173` (Docker: `3000`) | React + TypeScript + Vite + MUI UI | `http://localhost:5173` |
| `api-gateway` | `services/api-gateway/` | `8000` | FastAPI API Gateway, DB, audit, exports | `http://localhost:8000/api/v1/health` |
| `graphql-service` | `services/graphql-service/` | `8001` | Strawberry GraphQL Data Facade | `http://localhost:8001/health` |
| `mcp-server` | `services/mcp-server/` | `8002` | Read-only MCP Tool Server | `http://localhost:8002/health` |
| `agent-service` | `services/agent-service/` | `8003` | Multi-agent Orchestration Service | `http://localhost:8003/health` |
| `llm-gateway` | `services/llm-gateway/` | `4000` | LiteLLM Proxy (Claude + Langfuse + DB) & local mock gateway | `http://localhost:4000/health/liveliness` |
| `db` | Docker Compose | `5432` | Application PostgreSQL 16 | `localhost:5432/app_db` |
| `litellm-db` | Docker Compose | `5433` | LiteLLM Cost-Tracking PostgreSQL 16 | `localhost:5433/litellm_db` |

## Repository Layout

```text
Trinet-test/
├── services/
│   ├── frontend/              # React + TypeScript + Vite UI (Node 22, Vitest)
│   │   ├── src/
│   │   │   ├── api/           # API clients (axiosClient.ts, trinetApi.ts, ...)
│   │   │   ├── components/
│   │   │   ├── pages/
│   │   │   ├── routes/
│   │   │   ├── theme/
│   │   │   ├── types/
│   │   │   └── test/          # Vitest setup & tests
│   │   ├── Dockerfile
│   │   ├── nginx.conf
│   │   └── package.json
│   ├── api-gateway/           # FastAPI API Gateway & DB layer (port 8000)
│   │   ├── app/
│   │   │   ├── api/           # Central router + routes/ mounted at /api/v1
│   │   │   ├── clients/       # Internal service HTTP clients (agent_client.py)
│   │   │   ├── core/          # Settings, events, exceptions
│   │   │   ├── db/
│   │   │   │   ├── models/
│   │   │   │   └── repositories/
│   │   │   ├── rules/         # Deterministic rules engine
│   │   │   ├── schemas/
│   │   │   ├── services/
│   │   │   ├── adapters/      # Local fallback facade for offline tests
│   │   │   ├── agents/        # Local fallback pipeline for offline tests
│   │   │   └── main.py
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   ├── graphql-service/       # GraphQL Data Facade (port 8001)
│   │   ├── app/
│   │   │   ├── adapters/      # Source-system adapters (Salesforce, HR Passport, HR Prod, Legal)
│   │   │   └── main.py
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   ├── mcp-server/            # Read-only MCP Tool Server (port 8002)
│   │   ├── app/
│   │   │   ├── clients/       # Internal client calling graphql-service
│   │   │   └── main.py
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   ├── agent-service/         # Multi-agent Orchestration Service (port 8003)
│   │   ├── app/
│   │   │   ├── agents/
│   │   │   ├── clients/       # Internal clients (mcp-server, llm-gateway)
│   │   │   ├── rules/
│   │   │   └── main.py
│   │   ├── tests/
│   │   ├── Dockerfile
│   │   ├── pyproject.toml
│   │   └── requirements.txt
│   └── llm-gateway/           # LiteLLM Proxy config + local mock gateway (port 4000)
│       ├── litellm_config.yaml
│       ├── app/
│       ├── tests/
│       ├── Dockerfile
│       ├── pyproject.toml
│       └── requirements.txt
├── docker-compose.yml         # Full stack: DBs + all 6 services
├── .env.example               # Single root environment template
├── .python-version            # Python 3.12
├── .nvmrc                     # Node.js 22
├── .gitlab-ci.yml             # lint, typecheck, test, security, build & docker
└── README.md
```

### Runtime Request Flow

```text
frontend (5173 / 3000)
  └──► api-gateway (8000) ──► db / PostgreSQL (5432)
         └──► agent-service (8003)
                ├──► mcp-server (8002) ──► graphql-service (8001) ──► Salesforce / HR Passport / HR Prod / Legal
                └──► llm-gateway (4000) ──► LiteLLM (Claude + Langfuse + litellm-db:5433)
```

> **Prepare-only / Non-posting:** Agents never post funds to PeopleSoft or auto-approve cases. All payroll math, deductions, taxes, PTO rules, and state deadlines are computed deterministically with Python `Decimal` — never by an LLM.

## Quick Start

### Prerequisites
- Python **3.12** (see `.python-version`)
- Node.js **22** (see `.nvmrc`) & npm
- Docker & Docker Compose

### 1. Configure Environment
There is **one** root `.env.example` shared across all services and CI:

```bash
cp .env.example .env
```

### 2. Run the Full Stack with Docker Compose

```bash
docker compose up --build
```

Stop containers (preserving database volumes):

```bash
docker compose down
```

### 3. Local Development (Without Running All Containers)

You can run PostgreSQL via Docker Compose and run each Python service locally (reusing `services/api-gateway/.venv` or creating one venv per service):

```bash
# Databases (5432 & 5433)
docker compose up -d db litellm-db

# graphql-service (8001)
cd services/graphql-service && ../api-gateway/.venv/bin/uvicorn app.main:app --reload --port 8001

# mcp-server (8002)
cd services/mcp-server && ../api-gateway/.venv/bin/uvicorn app.main:app --reload --port 8002

# llm-gateway local mock proxy (4000) — or run LiteLLM via docker compose up -d llm-gateway
cd services/llm-gateway && ../api-gateway/.venv/bin/uvicorn app.main:app --reload --port 4000

# agent-service (8003)
cd services/agent-service && ../api-gateway/.venv/bin/uvicorn app.main:app --reload --port 8003

# api-gateway (8000)
cd services/api-gateway && source .venv/bin/activate && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# frontend (5173)
cd services/frontend && npm run dev
```

### 4. Checks & Tests

```bash
# api-gateway (rules, health, calculator, E2E scenarios)
cd services/api-gateway && .venv/bin/pytest

# Internal Python services
cd services/graphql-service && ../api-gateway/.venv/bin/pytest
cd services/mcp-server      && ../api-gateway/.venv/bin/pytest
cd services/agent-service   && ../api-gateway/.venv/bin/pytest
cd services/llm-gateway     && ../api-gateway/.venv/bin/pytest

# Frontend (Vitest + TypeScript + Vite build)
cd services/frontend && npm test && npm run typecheck && npm run build
```

## Architectural Boundaries
- **Source-system adapters** live in `services/graphql-service/app/adapters/`; service-to-service HTTP calls live in each service's `app/clients/` directory.
- **CORS** is configured **only** on `services/api-gateway` from `CORS_ORIGINS`; internal services do not expose CORS headers.
- **API routes** on `api-gateway` are served under `/api/v1` (with `/health` alias).
- **LLM Gateway** uses **LiteLLM** (`anthropic/claude-3-5-sonnet-20241022`) + **Langfuse** callbacks + dedicated PostgreSQL (`litellm-db`) for spend/cost tracking, pinned to `ghcr.io/berriai/litellm:v1.114.2`, with the local FastAPI mock gateway preserved in `services/llm-gateway/app/` for offline development and unit tests.
- **Local fallback** in `api-gateway` (`AGENTS_FALLBACK_LOCAL=true` by default locally, `"false"` in `docker-compose.yml`) and `agent-service` lets isolated tests and offline demos run cleanly without external API keys.

## End-to-End Acceptance Scenarios

1. **Standard Termination (`SO-34771230` — Noah Patel, WA, Voluntary):** Run AI → passes all 5 stages (`Approval Pending`) → **Mark as Reviewed** (`Review Completed`) → Export **JSON / DOC / PDF** (read-only / non-posting).
2. **Exception Termination (`SO-34771231` — Sofia Ramirez, CA, Involuntary):** Run AI → pauses at **Action Required** (`Net Pay Mismatch`) → **Accept & Confirm** / **Decline** with mandatory rationale → affected agents rerun → **Approval Pending** → **Mark as Reviewed** → Export.
3. **Revert Accidental Decision (before final approval):** Click **Revert Decision** with mandatory rationale → logs append-only `exception_reopened` → recalculates stage back to **Action Required**.
