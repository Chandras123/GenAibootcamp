from fastapi import APIRouter, status

from app.core.exceptions import AppException
from app.schemas.calculator import CalculatorRequest, CalculatorResponse

router = APIRouter(prefix="/calculator", tags=["Calculator"])


@router.post(
    "/calculate",
    response_model=CalculatorResponse,
    summary="Perform a basic arithmetic calculation",
)
def calculate(payload: CalculatorRequest) -> CalculatorResponse:
    if payload.operation == "add":
        result = payload.a + payload.b
    elif payload.operation == "subtract":
        result = payload.a - payload.b
    elif payload.operation == "multiply":
        result = payload.a * payload.b
    elif payload.operation == "divide":
        if payload.b == 0:
            raise AppException(
                message="Cannot divide by zero.",
                status_code=status.HTTP_400_BAD_REQUEST,
                code="division_by_zero",
            )
        result = payload.a / payload.b
    else:
        raise AppException(
            message="Unsupported operation.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="unsupported_operation",
        )

    return CalculatorResponse(
        a=payload.a,
        b=payload.b,
        operation=payload.operation,
        result=result,
    )
