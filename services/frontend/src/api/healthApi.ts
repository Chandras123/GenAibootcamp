import { axiosClient } from "./axiosClient";
import type { HealthResponse } from "../types/health";

export async function fetchHealthStatus(): Promise<HealthResponse> {
  const response = await axiosClient.get<HealthResponse>("/health");
  return response.data;
}
