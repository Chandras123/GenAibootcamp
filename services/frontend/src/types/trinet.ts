export type ServiceOrderStatus =
  | "Pending"
  | "In Progress"
  | "Action Required"
  | "Approval Pending"
  | "Review Completed"
  | "Failed";

export interface ServiceOrder {
  id: number;
  so_number: string;
  employee_id: string;
  employee_name: string;
  client_entity: string;
  state: string;
  termination_type: string;
  termination_date: string;
  sla_due_date: string;
  processing_mode: "AI" | "Manual";
  priority: "High" | "Medium" | "Low";
  status: ServiceOrderStatus;
  current_stage: string;
  current_stage_label: string;
  ai_confidence: number;
  special_instructions: string | null;
  waiting_on_team: string | null;
  assigned_analyst: string;
  final_net_pay: number | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardKPIs {
  open_service_orders: number;
  total_service_orders: number;
  ai_processing_count: number;
  manual_processing_count: number;
  action_required: number;
  action_required_high_priority: number;
  approval_pending: number;
  approval_pending_high_confidence: number;
  review_completed_today: number;
}

export interface DashboardInsight {
  id: string;
  title: string;
  description: string;
  action_label: string;
  filter_status: string;
  tone: "warning" | "info" | "neutral";
}

export interface RecentActivityItem {
  id: number;
  so_number: string | null;
  event_type: string;
  actor_name: string;
  stage: string | null;
  summary: string;
  created_at: string;
}

export interface DashboardSummary {
  kpis: DashboardKPIs;
  available_clients?: string[];
  insights: DashboardInsight[];
  recent_activity: RecentActivityItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface WorkflowStepItem {
  id: number;
  title: string;
  source_system: string;
  agent_name: string;
  status: "passed" | "flagged" | "info" | "failed";
  details: string | null;
  created_at: string;
}

export interface ExceptionEvidenceItem {
  label: string;
  value: string;
  tag: string;
}

export interface ExceptionFlagItem {
  id: number;
  stage: string;
  agent_name: string;
  category: string;
  severity: "high" | "medium" | "low";
  title: string;
  description: string;
  evidence: ExceptionEvidenceItem[];
  recommendation: string;
  recommended_values: Record<string, unknown>;
  source_refs: string[];
  status: "open" | "accepted" | "declined";
  analyst_decision: string | null;
  analyst_rationale: string | null;
  decided_by: string | null;
  decided_at: string | null;
}

export interface StageDetail {
  stage: string;
  label: string;
  status: string;
  agent_name: string;
  summary: string;
  duration_ms: number;
  steps: WorkflowStepItem[];
  flags: ExceptionFlagItem[];
}

export interface PayrollCalculationDetail {
  regular_earnings: number;
  pto_payout_hours: number;
  pto_payout_amount: number;
  other_earnings: number;
  gross_pay: number;
  pre_tax_deductions: number;
  federal_tax: number;
  state_tax: number;
  fica_tax: number;
  post_tax_deductions: number;
  total_deductions: number;
  system_net_pay: number;
  calculated_net_pay: number;
  variance: number;
  payment_method: string;
  check_date: string;
  statutory_deadline: string;
  pto_mandated: boolean;
  cobra_eligible: boolean;
  benefits_status: string;
  reconciled: boolean;
}

export interface AgentTraceItem {
  id: number;
  trace_id: string;
  so_number?: string;
  agent_name: string;
  stage: string;
  model_name: string;
  provider: string;
  prompt_summary: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens: number;
  cost_usd: number;
  latency_ms: number;
  status: string;
  created_at: string;
}

export interface ServiceOrderDetail {
  service_order: ServiceOrder;
  external_context: Record<string, unknown> | null;
  latest_run: {
    id: number;
    trace_id: string;
    run_number: number;
    status: string;
    current_stage: string;
    is_rerun: boolean;
    total_duration_ms: number;
    total_tokens: number;
    total_cost_usd: number;
    started_at: string;
    completed_at: string | null;
  } | null;
  runs_count: number;
  stages: StageDetail[];
  payroll_calculation: PayrollCalculationDetail | null;
  traces: AgentTraceItem[];
  exports: Array<{
    id: number;
    format: string;
    file_name: string;
    exported_by: string;
    created_at: string;
  }>;
  open_flags_count: number;
}

export interface FleetOverview {
  summary: {
    active_runs: number;
    registered_agents: number;
    total_invocations: number;
    total_tokens: number;
    total_cost_usd: number;
    avg_latency_ms: number;
    success_rate_pct?: number;
    escalated_pct?: number;
    flagged_count?: number;
    timeframe?: string;
  };
  agents: Array<{
    agent_name: string;
    calls: number;
    avg_latency_ms: number;
    total_tokens: number;
    total_cost_usd: number;
    flagged_count: number;
    success_rate_pct?: number;
    escalated_pct?: number;
    last_status: string;
    last_run_at: string;
  }>;
  traces: AgentTraceItem[];
  recent_activity: Array<{
    id: number;
    so_number: string | null;
    actor_name: string;
    actor_type: string;
    event_type: string;
    stage: string | null;
    trace_id: string | null;
    summary: string;
    created_at: string;
  }>;
}

export interface AnalyticsSummary {
  metrics: {
    total_service_orders: number;
    straight_through_rate_pct: number;
    mean_handle_time_ms: number;
    mean_handle_time_sec: number;
    agent_success_rate_pct: number;
    total_exceptions: number;
    open_exceptions: number;
    total_tokens: number;
    total_cost_usd: number;
  };
  volume_by_entity: Array<{ entity: string; count: number }>;
  cases_by_status: Array<{ status: string; count: number }>;
  cases_by_stage: Array<{ stage: string; count: number }>;
  exception_categories: Array<{ category: string; count: number }>;
  volume_by_state: Array<{ state: string; count: number }>;
}

export interface AuditEventItem {
  id: number;
  event_key: string;
  so_number: string | null;
  workflow_run_id: number | null;
  trace_id: string | null;
  event_type: string;
  actor_type: string;
  actor_name: string;
  source_system: string;
  stage: string | null;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogResponse extends PaginatedResponse<AuditEventItem> {
  available_event_types: string[];
}

export interface ConsolePreferences {
  email_on_confirmation_pause: boolean;
  daily_digest_completed: boolean;
  exception_alerts: boolean;
  require_analyst_confirmation: boolean;
  auto_complete_action_25_audits: boolean;
}

export interface IntegrationCardItem {
  id: string;
  code: string;
  name: string;
  color: string;
  description: string;
  status: string;
  sync_label: string;
  metric_label: string;
}

export interface PlatformSettings {
  app_name: string;
  version: string;
  environment: string;
  posting_mode: string;
  account?: {
    name: string;
    role: string;
    email: string;
  };
  preferences?: ConsolePreferences;
  integrations?: IntegrationCardItem[];
  llm_gateway: {
    provider: string;
    model: string;
    input_cost_per_1k: number;
    output_cost_per_1k: number;
    pii_redaction_enabled: boolean;
    used_for_math_or_legal: boolean;
  };
  data_facade_adapters: Array<{ name: string; mode: string; access: string }>;
  state_rules: Array<{
    state: string;
    state_name: string;
    involuntary_deadline_days: number;
    involuntary_rule: string;
    voluntary_deadline_days: number;
    pto_payout_mandated: boolean;
    citation: string;
  }>;
}
