# Project Structure & Local Setup Guide (Team Onboarding)

This repository is a **single monorepo** containing **6 separate services** plus PostgreSQL. Keeping all services in the same repo makes local integration, shared reviews, and Docker Compose orchestration straightforward.

---

## 1. Repository Layout

```text
Trinet-test/
├── frontend/                  # React + TypeScript + Vite + Material UI   (port 5173)
│   ├── src/
│   │   ├── api/               # Axios client & API modules
│   │   ├── components/        # Layout shell, shared UI chips, Kanban board
│   │   ├── pages/             # Route-level screens
│   │   ├── routes/            # React Router route definitions
│   │   ├── theme/             # MUI theme tokens
│   │   ├── types/             # TypeScript interfaces
│   │   └── test/              # Vitest + React Testing Library setup & tests
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.ts
│   ├── .env.example
│   └── .env
│
├── backend/                   # FastAPI API Gateway & PostgreSQL layer    (port 8000)
│   ├── app/
│   │   ├── api/               # Central router + /api/v1 endpoints
│   │   ├── core/              # Settings (.env), error handlers, SSE event bus
│   │   ├── db/                # SQLAlchemy base, engine/session, models, init/seed
│   │   ├── schemas/           # Pydantic schemas
│   │   ├── services/          # Core orchestration, HITL, export, audit, analytics
│   │   ├── adapters/          # Fallback/local data facade models
│   │   ├── agents/            # Fallback/local agent modules (used in unit tests)
│   │   ├── rules/             # Fallback/local deterministic rule modules
│   │   └── main.py            # FastAPI app entry point
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pyproject.toml
│   ├── .env.example
│   └── .env
│
├── agents/                    # Multi-agent orchestration service         (port 8001)
│   ├── app/
│   │   ├── adapters/          # Canonical Pydantic models
│   │   ├── agents/            # Specialist agents + LLM gateway HTTP client
│   │   ├── rules/             # Deterministic rules engine
│   │   └── main.py            # FastAPI service (/health, /v1/agents, /v1/orchestrate/stage)
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pyproject.toml
│   ├── .env.example
│   └── .env
│
├── mcp/                       # Read-only MCP tool server                 (port 8002)
│   ├── app/main.py            # FastAPI service (/health, /tools, /tools/call)
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pyproject.toml
│   ├── .env.example
│   └── .env
│
├── graphql/                   # Strawberry GraphQL Data Facade            (port 8003)
│   ├── app/
│   │   ├── adapters/          # Salesforce, HR Passport, HR Prod, Legal mock adapters
│   │   └── main.py            # FastAPI + GraphQLRouter (/health, /graphql, /api/v1/specs)
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pyproject.toml
│   ├── .env.example
│   └── .env
│
├── llmgateway/                # LLM Gateway + PII redaction + LangWatch   (port 8004)
│   ├── app/main.py            # FastAPI service (/health, /v1/generate, /v1/langwatch/traces)
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── pyproject.toml
│   ├── .env.example
│   └── .env
│
├── docker-compose.yml         # Runs PostgreSQL + all 6 services together
├── .env.example               # Root Compose env template
├── .env
├── .gitignore
└── README.md
```

---

## 2. Service Ports & Communication Flow

| Service | Default Port | Talks To | Health / Entry URL |
|---|---:|---|---|
| `frontend` | `5173` (Docker: `3000`) | `backend` | http://localhost:5173 |
| `backend` | `8000` | `db`, `agents` | http://localhost:8000/api/v1/health |
| `agents` | `8001` | `mcp`, `llmgateway` | http://localhost:8001/health |
| `mcp` | `8002` | `graphql` | http://localhost:8002/health |
| `graphql` | `8003` | Mock data adapters | http://localhost:8003/graphql |
| `llmgateway` | `8004` | LangWatch (stub/live) | http://localhost:8004/health |
| `db` (PostgreSQL 16) | `5432` | — | `localhost:5432/app_db` |

```text
frontend (5173)
  └──► backend (8000) ──► PostgreSQL (5432)
         └──► agents (8001)
                ├──► mcp (8002) ──► graphql (8003)
                └──► llmgateway (8004) ──► LangWatch
```

---

## 3. Prerequisites

- **Python** `3.12+`
- **Node.js** `20+` & **npm**
- **Docker** & **Docker Compose** (for PostgreSQL or full stack)

---

## 4. First-Time Setup

### Step 1: Copy `.env` files (if not already present)

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp agents/.env.example agents/.env
cp mcp/.env.example mcp/.env
cp graphql/.env.example graphql/.env
cp llmgateway/.env.example llmgateway/.env
```

### Step 2: Install Python Dependencies

You can use one shared virtual environment under `backend/.venv` for local development (or create a separate `.venv` inside each Python service):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -r ../graphql/requirements.txt
pip install -r ../mcp/requirements.txt
pip install -r ../llmgateway/requirements.txt
pip install -r ../agents/requirements.txt
cd ..
```

### Step 3: Install Frontend Dependencies

```bash
cd frontend
npm install
cd ..
```

---

## 5. Running the Project Locally

### Option A: Separate Terminals (Recommended for Active Dev)

```bash
# 1. PostgreSQL (5432)
docker compose up -d db

# 2. GraphQL Data Facade (8003)
cd graphql && ../backend/.venv/bin/uvicorn app.main:app --reload --port 8003

# 3. MCP Tool Server (8002)
cd mcp && ../backend/.venv/bin/uvicorn app.main:app --reload --port 8002

# 4. LLM Gateway (8004)
cd llmgateway && ../backend/.venv/bin/uvicorn app.main:app --reload --port 8004

# 5. Agents Service (8001)
cd agents && ../backend/.venv/bin/uvicorn app.main:app --reload --port 8001

# 6. Backend API Gateway (8000)
cd backend && source .venv/bin/activate && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# 7. Frontend (5173)
cd frontend && npm run dev
```

> Tip: To force `backend` to fail loudly instead of falling back locally if `agents` is down, set `AGENTS_FALLBACK_LOCAL=false` in `backend/.env`.

### Option B: Docker Compose (Full Stack)

```bash
docker compose up --build
```

Stop containers (data volume preserved):

```bash
docker compose down
```

---

## 6. Key Configuration Variables

| File | Variable | Default | Purpose |
|---|---|---|---|
| `backend/.env` | `DATABASE_URL` | `postgresql+psycopg://postgres:postgres@localhost:5432/app_db` | PostgreSQL connection string |
| `backend/.env` | `AGENTS_SERVICE_URL` | `http://localhost:8001` | Agents microservice base URL |
| `backend/.env` | `AGENTS_FALLBACK_LOCAL` | `true` (Docker: `false`) | Local fallback when running isolated unit tests |
| `backend/.env` | `CORS_ORIGINS` | `http://localhost:5173,...` | Allowed frontend origins |
| `agents/.env` | `MCP_SERVICE_URL` | `http://localhost:8002` | MCP tool server URL |
| `agents/.env` | `LLMGATEWAY_SERVICE_URL` | `http://localhost:8004` | LLM gateway base URL |
| `mcp/.env` | `GRAPHQL_SERVICE_URL` | `http://localhost:8003/graphql` | GraphQL endpoint URL |
| `llmgateway/.env` | `LLM_PROVIDER` / `LLM_MODEL` | `mock` / `trinet-narrator-v1` | LLM provider configuration |
| `llmgateway/.env` | `LANGWATCH_ENABLED` / `LANGWATCH_API_KEY` | `true` / *(blank = stub)* | LangWatch trace hook |
| `frontend/.env` | `VITE_API_BASE_URL` | `http://localhost:8000/api/v1` | Backend API URL for Axios |
| `frontend/.env` | `VITE_DEV_PROXY_TARGET` | `http://localhost:8000` | Vite `/api` dev proxy target |

---

## 7. Running Tests & Type Checks

```bash
# Python services
cd backend    && source .venv/bin/activate && pytest
cd graphql    && ../backend/.venv/bin/pytest
cd mcp        && ../backend/.venv/bin/pytest
cd llmgateway && ../backend/.venv/bin/pytest
cd agents     && ../backend/.venv/bin/pytest

# Frontend
cd frontend && npm test && npm run typecheck && npm run build
```

---

## 8. Team Conventions

- Keep **all 6 services in this single repository** — avoid splitting services onto separate branches.
- Never commit `.env` files with real secrets; update the matching `.env.example` whenever adding a new variable.
- Keep `agents`, `mcp`, `graphql`, and `llmgateway` runnable independently with their own `Dockerfile`, `requirements.txt`, and `GET /health` endpoint.
- Add automated tests inside the respective service's `tests/` (or `frontend/src/test/`) folder.
