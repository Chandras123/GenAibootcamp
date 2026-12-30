import { axiosClient } from "./axiosClient";
import type {
  CalculatorRequest,
  CalculatorResponse,
} from "../types/calculator";

export async function calculate(
  payload: CalculatorRequest,
): Promise<CalculatorResponse> {
  const response = await axiosClient.post<CalculatorResponse>(
    "/calculator/calculate",
    payload,
  );
  return response.data;
}
