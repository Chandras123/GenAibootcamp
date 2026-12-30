from functools import lru_cache
from typing import Annotated

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "TriNet AI WSE Termination Platform"
    app_version: str = "1.0.0"
    environment: str = Field(
        default="development",
        validation_alias=AliasChoices("APP_ENV", "ENVIRONMENT"),
    )
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    backend_host: str = "0.0.0.0"
    backend_port: int = Field(
        default=8000,
        validation_alias=AliasChoices("API_GATEWAY_PORT", "BACKEND_PORT"),
    )

    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ]

    # LLM Gateway (narrative/explanation only — never payroll math or legal rules)
    llm_provider: str = "mock"
    llm_model: str = "trinet-narrator-v1"
    llm_api_key: str | None = None
    llm_input_cost_per_1k: float = 0.003
    llm_output_cost_per_1k: float = 0.015

    # Internal microservice URLs (matches reference trinet-bootcamp-1 topology)
    graphql_service_url: str = "http://localhost:8001/graphql"
    mcp_server_url: str = Field(
        default="http://localhost:8002",
        validation_alias=AliasChoices("MCP_SERVER_URL", "MCP_SERVICE_URL"),
    )
    agent_service_url: str = Field(
        default="http://localhost:8003",
        validation_alias=AliasChoices("AGENT_SERVICE_URL", "AGENTS_SERVICE_URL"),
    )
    llm_gateway_url: str = Field(
        default="http://localhost:4000",
        validation_alias=AliasChoices("LLM_GATEWAY_URL", "LLMGATEWAY_SERVICE_URL"),
    )
    agents_fallback_local: bool = True

    # Operational defaults
    default_analyst_name: str = "Alicia Gomez"
    workflow_step_delay_ms: int = 120
    auto_seed_demo_data: bool = True

    postgres_user: str = "postgres"
    postgres_password: str = "postgres"
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "app_db"
    database_url: str | None = None

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [str(origin).strip() for origin in parsed if str(origin).strip()]
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        return value

    @property
    def app_env(self) -> str:
        return self.environment

    @property
    def agents_service_url(self) -> str:
        return self.agent_service_url

    @property
    def mcp_service_url(self) -> str:
        return self.mcp_server_url

    @property
    def llmgateway_service_url(self) -> str:
        return self.llm_gateway_url

    @property
    def sqlalchemy_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        return (
            f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
