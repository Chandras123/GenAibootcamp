import { ThemeProvider } from "@mui/material";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import * as calculatorApi from "../api/calculatorApi";
import * as healthApi from "../api/healthApi";
import * as trinetApi from "../api/trinetApi";
import { AppRoutes } from "../routes/AppRoutes";
import { theme } from "../theme/theme";

vi.mock("../api/healthApi");
vi.mock("../api/calculatorApi");
vi.mock("../api/trinetApi");

function renderWithRoute(initialRoute = "/") {
  return render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("TriNet AI WSE Termination Platform", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(trinetApi.fetchDashboardSummary).mockResolvedValue({
      kpis: {
        open_service_orders: 12,
        total_service_orders: 16,
        ai_processing_count: 14,
        manual_processing_count: 2,
        action_required: 4,
        action_required_high_priority: 4,
        approval_pending: 3,
        approval_pending_high_confidence: 3,
        review_completed_today: 4,
      },
      insights: [
        {
          id: "needs_action",
          title: "4 cases need your action",
          description: "AI has flagged these cases.",
          action_label: "Review cases",
          filter_status: "Action Required",
          tone: "warning",
        },
      ],
      recent_activity: [],
    });
    vi.mocked(trinetApi.fetchServiceOrders).mockResolvedValue({
      items: [
        {
          id: 1,
          so_number: "SO-34771205",
          employee_id: "EMP-100205",
          employee_name: "Angela Martinez",
          client_entity: "Meridian Logistics",
          state: "CA",
          termination_type: "Involuntary",
          termination_date: "2026-09-09",
          sla_due_date: "2026-09-09",
          processing_mode: "AI",
          priority: "High",
          status: "Action Required",
          current_stage: "payroll_calculation",
          current_stage_label: "Payroll Calculation",
          ai_confidence: 41,
          special_instructions: null,
          waiting_on_team: null,
          assigned_analyst: "Alicia Gomez",
          final_net_pay: 2450.32,
          reviewed_by: null,
          reviewed_at: null,
          created_at: "2026-09-09T10:00:00Z",
          updated_at: "2026-09-09T10:05:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 10,
      total_pages: 1,
    });
  });

  it("renders Termination Dashboard with KPIs and Service Orders table", async () => {
    renderWithRoute("/");
    expect(
      await screen.findByRole("heading", { name: "Termination Dashboard" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("SO-34771205")).toBeInTheDocument();
    expect(screen.getByText("Angela Martinez")).toBeInTheDocument();
    expect(screen.getByText("4 cases need your action")).toBeInTheDocument();
  });

  it("renders Service Order detail with AI Flagged Issue and Accept/Decline actions", async () => {
    vi.mocked(trinetApi.fetchServiceOrderDetail).mockResolvedValueOnce({
      service_order: {
        id: 1,
        so_number: "SO-34771205",
        employee_id: "EMP-100205",
        employee_name: "Angela Martinez",
        client_entity: "Meridian Logistics",
        state: "CA",
        termination_type: "Involuntary",
        termination_date: "2026-09-09",
        sla_due_date: "2026-09-09",
        processing_mode: "AI",
        priority: "High",
        status: "Action Required",
        current_stage: "payroll_calculation",
        current_stage_label: "Payroll Calculation",
        ai_confidence: 41,
        special_instructions: null,
        waiting_on_team: null,
        assigned_analyst: "Alicia Gomez",
        final_net_pay: 2450.32,
        reviewed_by: null,
        reviewed_at: null,
        created_at: "2026-09-09T10:00:00Z",
        updated_at: "2026-09-09T10:05:00Z",
      },
      external_context: null,
      latest_run: null,
      runs_count: 1,
      stages: [
        {
          stage: "payroll_calculation",
          label: "Payroll Calculation",
          status: "action_required",
          agent_name: "Payroll Calculation Agent",
          summary: "Net Pay Mismatch detected.",
          duration_ms: 150,
          steps: [],
          flags: [
            {
              id: 10,
              stage: "payroll_calculation",
              agent_name: "Payroll Calculation Agent",
              category: "Net Pay Mismatch",
              severity: "high",
              title: "Net Pay Mismatch — AI Suggests a Fix",
              description: "Omitted $312.50 vacation payout.",
              evidence: [],
              recommendation: "Confirm updated net pay.",
              recommended_values: {},
              source_refs: ["HR Prod Leave Ledger"],
              status: "open",
              analyst_decision: null,
              analyst_rationale: null,
              decided_by: null,
              decided_at: null,
            },
          ],
        },
      ],
      payroll_calculation: null,
      traces: [],
      exports: [],
      open_flags_count: 1,
    });

    renderWithRoute("/service-orders/SO-34771205");
    expect(
      await screen.findByText("Net Pay Mismatch — AI Suggests a Fix"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Net Pay" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
  });

  it("renders Audit Log page with search and filters", async () => {
    vi.mocked(trinetApi.fetchAuditLog).mockResolvedValueOnce({
      items: [
        {
          id: 1,
          event_key: "ev-1",
          so_number: "SO-34771205",
          workflow_run_id: 1,
          trace_id: "trc-123",
          event_type: "exception_detected",
          actor_type: "rule_engine",
          actor_name: "Payroll Calculation Agent",
          source_system: "Payroll Calculation",
          stage: "payroll_calculation",
          summary: "Flagged Net Pay Mismatch on SO-34771205",
          details: {},
          created_at: "2026-09-09T10:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      total_pages: 1,
      available_event_types: ["exception_detected"],
    });

    renderWithRoute("/audit-log");
    expect(await screen.findByText("Flagged Net Pay Mismatch on SO-34771205")).toBeInTheDocument();
  });

  it("renders system status health check page", async () => {
    vi.mocked(healthApi.fetchHealthStatus).mockResolvedValueOnce({
      status: "ok",
      service: "TriNet AI WSE Termination Platform",
      version: "1.0.0",
      environment: "test",
      database: { status: "connected", message: "PostgreSQL is reachable." },
    });

    renderWithRoute("/system-status");
    await waitFor(() => {
      expect(screen.getByText("OK")).toBeInTheDocument();
      expect(screen.getByText("CONNECTED")).toBeInTheDocument();
    });
  });

  it("calculates via backend API on calculator page", async () => {
    vi.mocked(calculatorApi.calculate).mockResolvedValueOnce({
      a: 10,
      b: 5,
      operation: "add",
      result: 15,
    });

    renderWithRoute("/calculator");
    fireEvent.click(screen.getByRole("button", { name: "Calculate" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("10 + 5 = 15");
    });
  });

  it("shows 'No matching service order' in global search autocomplete", async () => {
    renderWithRoute("/");
    const input = screen.getByPlaceholderText("Search service orders...");

    vi.mocked(trinetApi.fetchServiceOrders).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 8,
      total_pages: 1,
    });

    fireEvent.change(input, { target: { value: "so-12333333" } });

    expect(await screen.findByText("No matching service order")).toBeInTheDocument();
  });

  it("renders Agent Activity interactive network and filters on node click", async () => {
    vi.mocked(trinetApi.fetchFleetOverview).mockResolvedValue({
      summary: {
        active_runs: 0,
        registered_agents: 6,
        total_invocations: 12,
        total_tokens: 1500,
        total_cost_usd: 0.012,
        avg_latency_ms: 140,
        success_rate_pct: 91.7,
        escalated_pct: 8.3,
        flagged_count: 1,
        timeframe: "today",
      },
      agents: [
        {
          agent_name: "SO Validation Agent",
          calls: 6,
          avg_latency_ms: 110,
          total_tokens: 600,
          total_cost_usd: 0.005,
          flagged_count: 0,
          success_rate_pct: 100,
          escalated_pct: 0,
          last_status: "success",
          last_run_at: new Date().toISOString(),
        },
      ],
      traces: [],
      recent_activity: [],
    });

    renderWithRoute("/agent-activity");
    expect(await screen.findByText("Agent network")).toBeInTheDocument();
    expect(screen.getByText("Fleet Activity Feed")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Validation"));
    expect(await screen.findByText("Agent: SO Validation Agent")).toBeInTheDocument();
  });

  it("renders Settings page matching reference layout and toggles", async () => {
    vi.mocked(trinetApi.fetchPlatformSettings).mockResolvedValueOnce({
      app_name: "TriNet AI WSE Termination Platform",
      version: "1.0.0",
      environment: "development",
      posting_mode: "read_only_non_posting",
      account: {
        name: "Alicia Gomez",
        role: "Payroll Analyst",
        email: "agomez@trinet.com",
      },
      preferences: {
        email_on_confirmation_pause: true,
        daily_digest_completed: true,
        exception_alerts: true,
        require_analyst_confirmation: true,
        auto_complete_action_25_audits: true,
      },
      integrations: [
        {
          id: "salesforce",
          code: "SF",
          name: "Salesforce",
          color: "#2563EB",
          description: "Service order lifecycle.",
          status: "Connected",
          sync_label: "Sync: Live",
          metric_label: "9 service orders synced today",
        },
        {
          id: "legal_rules",
          code: "LC",
          name: "Legal Compliance Rules",
          color: "#334155",
          description: "State pay rules.",
          status: "Needs Attention",
          sync_label: "Sync: Degraded",
          metric_label: "Owner unconfirmed — manual spreadsheet",
        },
      ],
      llm_gateway: {
        provider: "mock",
        model: "trinet-narrator-v1",
        input_cost_per_1k: 0.003,
        output_cost_per_1k: 0.015,
        pii_redaction_enabled: true,
        used_for_math_or_legal: false,
      },
      data_facade_adapters: [],
      state_rules: [],
    });

    renderWithRoute("/settings");
    expect(await screen.findByText("Account")).toBeInTheDocument();
    expect(screen.getByText("Notification Preferences")).toBeInTheDocument();
    expect(screen.getByText("Automation Thresholds")).toBeInTheDocument();
    expect(screen.getByText("Integrations")).toBeInTheDocument();
    expect(screen.getByText("Salesforce")).toBeInTheDocument();
    expect(screen.getByText("Legal Compliance Rules")).toBeInTheDocument();
  });

  it("renders 404 page for unknown routes", () => {
    renderWithRoute("/unknown-route");
    expect(screen.getByText("404")).toBeInTheDocument();
  });

  it("opens Ask AI drawer with reference chips, context bar, and remove context button", async () => {
    vi.mocked(trinetApi.askAssistant).mockResolvedValueOnce({
      answer: "SO-34771205 needs analyst review.",
      related_so_numbers: ["SO-34771205"],
    });
    vi.mocked(trinetApi.fetchServiceOrderDetail).mockResolvedValueOnce({
      service_order: {
        id: 1,
        so_number: "SO-34771205",
        employee_id: "EMP-100205",
        employee_name: "Angela Martinez",
        client_entity: "Meridian Logistics",
        state: "CA",
        termination_type: "Involuntary",
        termination_date: "2026-09-09",
        sla_due_date: "2026-09-09",
        processing_mode: "AI",
        priority: "High",
        status: "Action Required",
        current_stage: "payroll_calculation",
        current_stage_label: "Payroll Calculation",
        ai_confidence: 41,
        special_instructions: null,
        waiting_on_team: null,
        assigned_analyst: "Alicia Gomez",
        final_net_pay: 2450.32,
        reviewed_by: null,
        reviewed_at: null,
        created_at: "2026-09-09T10:00:00Z",
        updated_at: "2026-09-09T10:05:00Z",
      },
      external_context: null,
      latest_run: null,
      runs_count: 1,
      stages: [],
      payroll_calculation: null,
      traces: [],
      exports: [],
      open_flags_count: 1,
    });

    renderWithRoute("/service-orders/SO-34771205");
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));

    expect(await screen.findByText("✦ Ask AI")).toBeInTheDocument();
    const appBar = document.querySelector(".MuiAppBar-root");
    const drawerModal = document.querySelector(".MuiDrawer-modal");
    expect(appBar).not.toBeNull();
    expect(drawerModal).not.toBeNull();
    expect(Number(window.getComputedStyle(drawerModal!).zIndex)).toBeGreaterThan(
      Number(window.getComputedStyle(appBar!).zIndex),
    );
    expect(screen.getByRole("button", { name: "Close Ask AI" })).toBeInTheDocument();
    expect(
      screen.getByText(/Here's your termination pipeline for today/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "What needs my attention?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "How many cases today?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Any action required?" })).toBeInTheDocument();

    expect(screen.getByText("Context: SO-34771205")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove context" }));
    expect(screen.queryByText("Context: SO-34771205")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Any action required?" }));
    expect(trinetApi.askAssistant).toHaveBeenCalledWith("Any action required?");
    expect(await screen.findByText("SO-34771205 needs analyst review.")).toBeInTheDocument();
  });
});
