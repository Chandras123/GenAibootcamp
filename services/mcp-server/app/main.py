import json
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.clients.graphql_client import GRAPHQL_SERVICE_URL, query_graphql

TOOLS: list[dict[str, Any]] = [
    {
        "name": "get_case_context",
        "description": "Read-only unified context from Salesforce, HR Passport, HR Prod, and Legal Rules via GraphQL.",
        "read_only": True,
        "input_schema": {
            "type": "object",
            "properties": {
                "so_number": {"type": "string"},
                "external_spec": {"type": "object"},
            },
            "required": ["so_number"],
        },
    },
    {
        "name": "get_legal_rule",
        "description": "Read-only state statutory final-pay and PTO rule lookup via GraphQL.",
        "read_only": True,
        "input_schema": {
            "type": "object",
            "properties": {"state": {"type": "string"}},
            "required": ["state"],
        },
    },
    {
        "name": "list_service_orders",
        "description": "Read-only list of Salesforce termination service orders via GraphQL.",
        "read_only": True,
        "input_schema": {"type": "object", "properties": {}},
    },
]


class ToolCallRequest(BaseModel):
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


def create_app() -> FastAPI:
    app = FastAPI(title="TriNet MCP Tool Server", version="1.0.0")

    @app.get("/health", tags=["Health"])
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": "mcp-server",
            "version": "1.0.0",
            "graphql_url": GRAPHQL_SERVICE_URL,
        }

    @app.get("/tools", tags=["MCP Tools"])
    def list_tools() -> dict[str, Any]:
        return {"tools": TOOLS, "read_only": True}

    @app.post("/tools/call", tags=["MCP Tools"])
    def call_tool(request: ToolCallRequest) -> dict[str, Any]:
        if request.tool_name == "get_case_context":
            so_number = request.arguments.get("so_number")
            if not so_number:
                raise HTTPException(status_code=400, detail="so_number is required.")
            ext_spec = request.arguments.get("external_spec")
            ext_json = json.dumps(ext_spec) if ext_spec else None
            data = query_graphql(
                """
                query CaseCtx($soNumber: String!, $extJson: String) {
                  caseContext(soNumber: $soNumber, externalSpecJson: $extJson) {
                    soNumber
                    contextJson
                  }
                }
                """,
                {"soNumber": so_number, "extJson": ext_json},
            )
            node = data.get("caseContext")
            if not node:
                raise HTTPException(status_code=404, detail=f"Service order {so_number} not found.")
            return {
                "tool_name": request.tool_name,
                "result": json.loads(node["contextJson"]),
            }

        if request.tool_name == "get_legal_rule":
            state = request.arguments.get("state")
            if not state:
                raise HTTPException(status_code=400, detail="state is required.")
            data = query_graphql(
                """
                query Rule($state: String!) {
                  legalRule(state: $state) {
                    state
                    stateName
                    involuntaryDeadlineDays
                    involuntaryDeadlineRule
                    voluntaryDeadlineDays
                    ptoPayoutMandated
                    citation
                  }
                }
                """,
                {"state": state},
            )
            return {"tool_name": request.tool_name, "result": data.get("legalRule")}

        if request.tool_name == "list_service_orders":
            data = query_graphql(
                "{ serviceOrders { soNumber employeeId employeeName clientEntity state terminationType processingMode } }"
            )
            return {"tool_name": request.tool_name, "result": data.get("serviceOrders", [])}

        raise HTTPException(status_code=404, detail=f"Unknown MCP tool: {request.tool_name}")

    return app


app = create_app()
