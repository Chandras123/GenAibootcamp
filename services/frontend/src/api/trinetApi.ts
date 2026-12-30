import { API_BASE_URL, axiosClient } from "./axiosClient";
import type {
  AnalyticsSummary,
  AuditLogResponse,
  DashboardSummary,
  FleetOverview,
  PaginatedResponse,
  PlatformSettings,
  ServiceOrder,
  ServiceOrderDetail,
} from "../types/trinet";

export interface ServiceOrderQuery {
  search?: string;
  status?: string;
  priority?: string;
  state?: string;
  client_entity?: string;
  pay_type?: string;
  min_confidence?: number;
  confidence_range?: string;
  processing_mode?: string;
  waiting_only?: boolean;
  sort_by?: string;
  sort_dir?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const { data } = await axiosClient.get<DashboardSummary>("/dashboard");
  return data;
}

export async function fetchServiceOrders(
  params: ServiceOrderQuery,
): Promise<PaginatedResponse<ServiceOrder>> {
  const { data } = await axiosClient.get<PaginatedResponse<ServiceOrder>>(
    "/service-orders",
    { params },
  );
  return data;
}

export interface CreateServiceOrderInput {
  so_number?: string;
  employee_name: string;
  client_entity: string;
  state: string;
  termination_type: "Voluntary" | "Involuntary" | "Death";
  termination_date?: string;
  processing_mode?: "AI" | "Manual";
  hourly_rate?: number;
  regular_hours_owed?: number;
  pto_balance_hours?: number;
  pre_tax_deductions?: number;
  simulate_omitted_pto?: boolean;
  simulate_active_loa?: boolean;
  simulate_garnishment?: boolean;
  special_instructions?: string;
}

export async function createServiceOrder(
  payload: CreateServiceOrderInput,
): Promise<{ service_order: ServiceOrder }> {
  const { data } = await axiosClient.post<{ service_order: ServiceOrder }>(
    "/service-orders",
    payload,
  );
  return data;
}

export async function fetchServiceOrderDetail(
  soIdentifier: string,
): Promise<ServiceOrderDetail> {
  const { data } = await axiosClient.get<ServiceOrderDetail>(
    `/service-orders/${encodeURIComponent(soIdentifier)}`,
  );
  return data;
}

export async function processServiceOrder(
  soIdentifier: string,
  options?: { is_rerun?: boolean; start_stage?: string; run_sync?: boolean },
) {
  const { data } = await axiosClient.post(
    `/service-orders/${encodeURIComponent(soIdentifier)}/process`,
    options || {},
  );
  return data;
}

export async function resolveExceptionFlag(
  flagId: number,
  payload: { decision: "accept" | "decline"; rationale: string; analyst_name?: string },
) {
  const { data } = await axiosClient.post(`/exceptions/${flagId}/resolve`, payload);
  return data;
}

export async function reopenExceptionFlag(
  flagId: number,
  payload: { rationale: string; analyst_name?: string },
) {
  const { data } = await axiosClient.post(`/exceptions/${flagId}/reopen`, payload);
  return data;
}

export async function approveServiceOrder(
  soIdentifier: string,
  payload?: { analyst_name?: string; notes?: string },
) {
  const { data } = await axiosClient.post(
    `/service-orders/${encodeURIComponent(soIdentifier)}/approve`,
    payload || {},
  );
  return data;
}

export async function bulkApproveServiceOrders(
  service_order_ids: number[],
  analyst_name?: string,
) {
  const { data } = await axiosClient.post("/service-orders/bulk-approve", {
    service_order_ids,
    analyst_name,
  });
  return data as { approved: string[]; skipped: Array<{ id: string; reason: string }>; approved_count: number };
}

export async function downloadServiceOrderExport(
  soNumber: string,
  format: "json" | "doc" | "pdf",
): Promise<void> {
  const response = await axiosClient.get(
    `/service-orders/${encodeURIComponent(soNumber)}/export`,
    {
      params: { format },
      responseType: "blob",
    },
  );
  const ext = format === "doc" ? "docx" : format;
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.setAttribute("download", `${soNumber}_payment_package.${ext}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}

export async function askAssistant(question: string) {
  const { data } = await axiosClient.post<{
    answer: string;
    related_so_numbers: string[];
  }>("/service-orders/ask-ai", { question });
  return data;
}

export async function fetchFleetOverview(params?: {
  timeframe?: "today" | "week" | "month" | "all";
  agent_name?: string;
  event_type?: string;
}): Promise<FleetOverview> {
  const { data } = await axiosClient.get<FleetOverview>("/fleet", { params });
  return data;
}

export async function fetchAnalyticsSummary(): Promise<AnalyticsSummary> {
  const { data } = await axiosClient.get<AnalyticsSummary>("/analytics");
  return data;
}

export async function fetchAuditLog(params: {
  search?: string;
  event_type?: string;
  actor_type?: string;
  so_number?: string;
  page?: number;
  page_size?: number;
}): Promise<AuditLogResponse> {
  const { data } = await axiosClient.get<AuditLogResponse>("/audit", { params });
  return data;
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const { data } = await axiosClient.get<PlatformSettings>("/settings");
  return data;
}

export async function updateConsolePreferences(
  payload: import("../types/trinet").ConsolePreferences,
): Promise<import("../types/trinet").ConsolePreferences> {
  const { data } = await axiosClient.put<import("../types/trinet").ConsolePreferences>(
    "/settings/preferences",
    payload,
  );
  return data;
}

export function getFleetStreamUrl(): string {
  return `${API_BASE_URL}/fleet/stream`;
}
