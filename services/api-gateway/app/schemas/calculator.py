from typing import Literal

from pydantic import BaseModel

OperationType = Literal["add", "subtract", "multiply", "divide"]


class CalculatorRequest(BaseModel):
    a: float
    b: float
    operation: OperationType


class CalculatorResponse(BaseModel):
    a: float
    b: float
    operation: OperationType
    result: float
