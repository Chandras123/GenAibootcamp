export type CalculatorOperation = "add" | "subtract" | "multiply" | "divide";

export interface CalculatorRequest {
  a: number;
  b: number;
  operation: CalculatorOperation;
}

export interface CalculatorResponse extends CalculatorRequest {
  result: number;
}
