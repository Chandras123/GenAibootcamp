import json
from typing import Any

from fastapi import FastAPI
import strawberry
from strawberry.fastapi import GraphQLRouter

from app.adapters.facade import data_facade
from app.adapters.legal_rules import STATE_RULES


@strawberry.type
class CaseContextResult:
    so_number: str
    employee_name: str
    client_entity: str
    state: str
    termination_type: str
    context_json: str


@strawberry.type
class LegalRuleResult:
    state: str
    state_name: str
    involuntary_deadline_days: int
    involuntary_deadline_rule: str
    voluntary_deadline_days: int
    pto_payout_mandated: bool
    citation: str


@strawberry.type
class ServiceOrderSummary:
    so_number: str
    employee_id: str
    employee_name: str
    client_entity: str
    state: str
    termination_type: str
    processing_mode: str


@strawberry.type
class Query:
    @strawberry.field
    def case_context(
        self,
        so_number: str,
        external_spec_json: str | None = None,
    ) -> CaseContextResult | None:
        ext_spec: dict[str, Any] | None = None
        if external_spec_json:
            ext_spec = json.loads(external_spec_json)
        try:
            ctx = data_facade.get_case_context(so_number, external_spec=ext_spec)
        except KeyError:
            return None
        return CaseContextResult(
            so_number=ctx.salesforce.so_number,
            employee_name=ctx.salesforce.employee_name,
            client_entity=ctx.salesforce.client_entity,
            state=ctx.salesforce.state,
            termination_type=ctx.salesforce.termination_type,
            context_json=json.dumps(ctx.model_dump(mode="json")),
        )

    @strawberry.field
    def service_orders(self) -> list[ServiceOrderSummary]:
        return [
            ServiceOrderSummary(
                so_number=s["so_number"],
                employee_id=s["employee_id"],
                employee_name=s["employee_name"],
                client_entity=s["client_entity"],
                state=s["state"],
                termination_type=s["termination_type"],
                processing_mode=s.get("processing_mode", "AI"),
            )
            for s in data_facade.list_mock_specs()
        ]

    @strawberry.field
    def legal_rule(self, state: str) -> LegalRuleResult:
        r = data_facade.get_legal_rule(state)
        return LegalRuleResult(
            state=r.state,
            state_name=r.state_name,
            involuntary_deadline_days=r.involuntary_deadline_days,
            involuntary_deadline_rule=r.involuntary_deadline_rule,
            voluntary_deadline_days=r.voluntary_deadline_days,
            pto_payout_mandated=r.pto_payout_mandated,
            citation=r.citation,
        )

    @strawberry.field
    def supported_states(self) -> list[str]:
        return sorted(STATE_RULES.keys())


schema = strawberry.Schema(query=Query)


def create_app() -> FastAPI:
    app = FastAPI(title="TriNet GraphQL Data Facade", version="1.0.0")

    @app.get("/health", tags=["Health"])
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": "graphql-data-facade",
            "version": "1.0.0",
        }

    @app.get("/api/v1/specs", tags=["Mock Data"])
    def list_specs() -> dict[str, Any]:
        specs = data_facade.list_mock_specs()
        serialized = []
        for s in specs:
            item = {}
            for k, v in s.items():
                item[k] = v.isoformat() if hasattr(v, "isoformat") else str(v) if type(v).__name__ == "Decimal" else v
            serialized.append(item)
        return {"items": serialized, "total": len(serialized)}

    graphql_app = GraphQLRouter(schema)
    app.include_router(graphql_app, prefix="/graphql")
    return app


app = create_app()
