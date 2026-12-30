import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import FilterAltOutlinedIcon from "@mui/icons-material/FilterAltOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import ScheduleIcon from "@mui/icons-material/Schedule";
import TableRowsOutlinedIcon from "@mui/icons-material/TableRowsOutlined";
import TuneIcon from "@mui/icons-material/Tune";
import ViewKanbanOutlinedIcon from "@mui/icons-material/ViewKanbanOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Select,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import {
  bulkApproveServiceOrders,
  createServiceOrder,
  fetchDashboardSummary,
  fetchServiceOrders,
  processServiceOrder,
} from "../api/trinetApi";
import {
  AgentAvatar,
  ConfidenceBadge,
  formatRelativeTime,
  formatShortDate,
  getActivityBadge,
  PriorityDot,
  StatusPill,
} from "../components/common/StatusChip";
import { KanbanBoard } from "../components/serviceOrders/KanbanBoard";
import { TRINET_BLUE, TRINET_BORDER, TRINET_CRIMSON } from "../theme/theme";
import type { DashboardSummary, ServiceOrder } from "../types/trinet";

const STATUS_OPTIONS = [
  { value: "Action Required", label: "Action Required" },
  { value: "Approval Pending", label: "Approval Pending" },
  { value: "Review Completed", label: "Completed" },
  { value: "Pending", label: "Pending" },
];

const PRIORITY_OPTIONS = ["High", "Medium", "Low"];
const STATE_OPTIONS = ["CA", "CO", "FL", "GA", "IL", "MA", "NY", "OH", "TX", "WA"];
const PAY_TYPE_OPTIONS = ["Salaried", "Hourly"];
const TERMINATION_TYPE_OPTIONS = ["Voluntary", "Involuntary", "Death"];
const CONFIDENCE_OPTIONS = [
  { label: "Below 50%", value: "low" },
  { label: "50% – 80%", value: "mid" },
  { label: "Above 80%", value: "high" },
];

type FilterCategory =
  | "status"
  | "priority"
  | "confidence"
  | "client"
  | "pay_type"
  | "state";

function KPICard({
  label,
  value,
  subtext,
  icon,
  iconBg,
  iconColor,
  onClick,
}: {
  label: string;
  value: number;
  subtext: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  onClick?: () => void;
}) {
  return (
    <Card
      elevation={0}
      onClick={onClick}
      sx={{
        cursor: onClick ? "pointer" : "default",
        transition: "border-color 0.15s ease",
        "&:hover": onClick ? { borderColor: "#CBD5E1" } : undefined,
      }}
    >
      <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box>
            <Typography
              sx={{
                fontSize: "11px",
                fontWeight: 600,
                letterSpacing: "0.03em",
                color: "#64748B",
                textTransform: "uppercase",
              }}
            >
              {label}
            </Typography>
            <Typography
              sx={{
                fontSize: "26px",
                fontWeight: 600,
                lineHeight: 1,
                mt: 0.75,
                mb: 0.6,
                color: "#0F172A",
              }}
            >
              {value}
            </Typography>
            <Typography sx={{ fontSize: "11.5px", color: "#64748B" }}>
              {subtext}
            </Typography>
          </Box>
          <Box
            sx={{
              width: 30,
              height: 30,
              borderRadius: 1.5,
              bgcolor: iconBg,
              color: iconColor,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [allOrdersForKanban, setAllOrdersForKanban] = useState<ServiceOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Multi-select filters state (matching reference Images 1–5)
  const [tab, setTab] = useState<"All" | "AI" | "Manual">("All");
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const initialStatus = searchParams.get("status");
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(
    initialStatus && initialStatus !== "All" ? [initialStatus] : [],
  );
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [selectedStates, setSelectedStates] = useState<string[]>([]);
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [selectedPayTypes, setSelectedPayTypes] = useState<string[]>([]);
  const [selectedConfidences, setSelectedConfidences] = useState<string[]>([]);
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [activeInsight, setActiveInsight] = useState<string | null>(
    initialStatus === "Action Required"
      ? "needs_action"
      : initialStatus === "Approval Pending"
        ? "awaiting_approval"
        : null,
  );
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");

  const toggleMulti = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    val: string,
  ) => {
    setter((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val],
    );
    setPage(1);
  };

  // Compact dropdown filter menus (Screenshots 6, 7, 8)
  const [statusAnchor, setStatusAnchor] = useState<null | HTMLElement>(null);
  const [priorityAnchor, setPriorityAnchor] = useState<null | HTMLElement>(null);
  const [filtersAnchor, setFiltersAnchor] = useState<null | HTMLElement>(null);
  const [activeFilterCategory, setActiveFilterCategory] = useState<FilterCategory | null>(null);

  // Selection & actions
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [processingSo, setProcessingSo] = useState<string | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    severity: "success" | "error" | "info";
  } | null>(null);

  // Create Service Order modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newEmployee, setNewEmployee] = useState("");
  const [newClient, setNewClient] = useState("Meridian Logistics");
  const [newState, setNewState] = useState("CA");
  const [newType, setNewType] = useState<"Voluntary" | "Involuntary" | "Death">("Involuntary");
  const [newHourlyRate, setNewHourlyRate] = useState("45");
  const [newPtoHours, setNewPtoHours] = useState("12");
  const [newOmitPto, setNewOmitPto] = useState(false);
  const [newActiveLoa, setNewActiveLoa] = useState(false);
  const [newInstructions, setNewInstructions] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const handleCreateOrder = async () => {
    if (newEmployee.trim().length < 2) {
      setCreateError("Employee name is required.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await createServiceOrder({
        employee_name: newEmployee.trim(),
        client_entity: newClient.trim() || "Meridian Logistics",
        state: newState,
        termination_type: newType,
        hourly_rate: Number(newHourlyRate) || 40,
        regular_hours_owed: 80,
        pto_balance_hours: Number(newPtoHours) || 0,
        simulate_omitted_pto: newOmitPto,
        simulate_active_loa: newActiveLoa,
        special_instructions: newInstructions.trim() || undefined,
      });
      setCreateOpen(false);
      setNewEmployee("");
      setNewInstructions("");
      setNewOmitPto(false);
      setNewActiveLoa(false);
      setToast({
        msg: `Created ${res.service_order.so_number} (${res.service_order.employee_name}). Ready to run AI!`,
        severity: "success",
      });
      await loadData();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create service order.");
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    const spSearch = searchParams.get("search");
    const spStatus = searchParams.get("status");
    if (spSearch !== null) setSearch(spSearch);
    if (spStatus !== null) {
      if (spStatus === "All") {
        setSelectedStatuses([]);
        setActiveInsight(null);
      } else {
        setSelectedStatuses([spStatus]);
        setSelectedConfidences([]);
        if (spStatus === "Action Required") {
          setActiveInsight("needs_action");
        } else if (spStatus === "Approval Pending") {
          setActiveInsight("awaiting_approval");
        } else {
          setActiveInsight(null);
        }
      }
    }
  }, [searchParams]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const statusParam = selectedStatuses.length ? selectedStatuses.join(",") : undefined;
      const priorityParam = selectedPriorities.length ? selectedPriorities.join(",") : undefined;
      const stateParam = selectedStates.length ? selectedStates.join(",") : undefined;
      const clientParam = selectedClients.length ? selectedClients.join(",") : undefined;
      const payTypeParam = selectedPayTypes.length ? selectedPayTypes.join(",") : undefined;
      const confParam = selectedConfidences.length ? selectedConfidences.join(",") : undefined;

      const [dashData, listData] = await Promise.all([
        fetchDashboardSummary(),
        fetchServiceOrders({
          search: search || undefined,
          status: statusParam,
          priority: priorityParam,
          state: stateParam,
          client_entity: clientParam,
          pay_type: payTypeParam,
          confidence_range: confParam,
          processing_mode: tab !== "All" ? tab : undefined,
          waiting_only: waitingOnly,
          sort_by: sortBy,
          sort_dir: sortDir,
          page,
          page_size: pageSize,
        }),
      ]);
      setSummary(dashData);
      setOrders(listData.items);
      setTotal(listData.total);
      setTotalPages(listData.total_pages);
      window.dispatchEvent(new Event("trinet:dashboard-updated"));

      if (viewMode === "kanban") {
        const kanbanData = await fetchServiceOrders({
          search: search || undefined,
          priority: priorityParam,
          state: stateParam,
          client_entity: clientParam,
          pay_type: payTypeParam,
          confidence_range: confParam,
          processing_mode: tab !== "All" ? tab : undefined,
          waiting_only: waitingOnly,
          page: 1,
          page_size: 100,
        });
        setAllOrdersForKanban(kanbanData.items);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load termination dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [
    search,
    selectedStatuses,
    selectedPriorities,
    selectedStates,
    selectedClients,
    selectedPayTypes,
    selectedConfidences,
    tab,
    waitingOnly,
    sortBy,
    sortDir,
    page,
    pageSize,
    viewMode,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir("asc");
    }
    setPage(1);
  };

  const applyInsightFilter = (insightId: string, filterStatus: string) => {
    setPage(1);
    if (activeInsight === insightId) {
      clearFilters();
      return;
    }
    setActiveInsight(insightId);
    setSelectedPriorities([]);
    setSelectedStates([]);
    setSelectedClients([]);
    setSelectedPayTypes([]);
    if (filterStatus === "waiting_team") {
      setWaitingOnly(true);
      setSelectedStatuses([]);
      setSelectedConfidences([]);
      setSearchParams({});
    } else if (filterStatus === "Approval Pending") {
      setWaitingOnly(false);
      setSelectedStatuses(["Approval Pending"]);
      setSelectedConfidences(["high"]);
      setSearchParams({ status: "Approval Pending" });
    } else {
      setWaitingOnly(false);
      setSelectedStatuses([filterStatus]);
      setSelectedConfidences([]);
      setSearchParams({ status: filterStatus });
    }
  };

  const handleProcessOrder = async (soNumber: string) => {
    setProcessingSo(soNumber);
    try {
      const res = await processServiceOrder(soNumber, { run_sync: true });
      setToast({
        msg: `${soNumber} processed → ${res.service_order_status}`,
        severity: res.service_order_status === "Action Required" ? "info" : "success",
      });
      await loadData();
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Failed to run workflow.",
        severity: "error",
      });
    } finally {
      setProcessingSo(null);
    }
  };

  const approvalPendingVisible = orders.filter((o) => o.status === "Approval Pending");

  const handleToggleSelectAll = () => {
    const visibleIds = approvalPendingVisible.map((o) => o.id);
    if (visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleIds);
    }
  };

  const handleToggleRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    setBulkLoading(true);
    try {
      const res = await bulkApproveServiceOrders(selectedIds);
      setToast({
        msg: `Marked ${res.approved_count} order(s) as Reviewed.`,
        severity: "success",
      });
      setSelectedIds([]);
      await loadData();
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Bulk approval failed.",
        severity: "error",
      });
    } finally {
      setBulkLoading(false);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setSelectedStatuses([]);
    setSelectedPriorities([]);
    setSelectedStates([]);
    setSelectedClients([]);
    setSelectedPayTypes([]);
    setSelectedConfidences([]);
    setWaitingOnly(false);
    setActiveInsight(null);
    setTab("All");
    setPage(1);
    setSearchParams({});
  };

  // Build active filter chips (matching reference Images 1–5)
  const appliedChips: Array<{ key: string; label: string; onDelete: () => void }> = [];
  for (const st of selectedStatuses) {
    const label = st === "Review Completed" ? "Completed" : st;
    appliedChips.push({
      key: `status-${st}`,
      label: `Status: ${label}`,
      onDelete: () => {
        setSelectedStatuses((prev) => prev.filter((x) => x !== st));
        setActiveInsight(null);
        setPage(1);
      },
    });
  }
  for (const pr of selectedPriorities) {
    appliedChips.push({
      key: `priority-${pr}`,
      label: `Priority: ${pr}`,
      onDelete: () => {
        setSelectedPriorities((prev) => prev.filter((x) => x !== pr));
        setPage(1);
      },
    });
  }
  for (const cf of selectedConfidences) {
    const lbl = CONFIDENCE_OPTIONS.find((o) => o.value === cf)?.label || cf;
    appliedChips.push({
      key: `conf-${cf}`,
      label: `AI Confidence: ${lbl}`,
      onDelete: () => {
        setSelectedConfidences((prev) => prev.filter((x) => x !== cf));
        setActiveInsight(null);
        setPage(1);
      },
    });
  }
  for (const cl of selectedClients) {
    appliedChips.push({
      key: `client-${cl}`,
      label: `Client Entity: ${cl}`,
      onDelete: () => {
        setSelectedClients((prev) => prev.filter((x) => x !== cl));
        setPage(1);
      },
    });
  }
  for (const pt of selectedPayTypes) {
    appliedChips.push({
      key: `pay-${pt}`,
      label: `Pay Type: ${pt}`,
      onDelete: () => {
        setSelectedPayTypes((prev) => prev.filter((x) => x !== pt));
        setPage(1);
      },
    });
  }
  for (const sCode of selectedStates) {
    appliedChips.push({
      key: `state-${sCode}`,
      label: `State: ${sCode}`,
      onDelete: () => {
        setSelectedStates((prev) => prev.filter((x) => x !== sCode));
        setPage(1);
      },
    });
  }
  if (waitingOnly) {
    appliedChips.push({
      key: "waiting",
      label: "Waiting on another team",
      onDelete: () => {
        setWaitingOnly(false);
        setActiveInsight(null);
        setPage(1);
      },
    });
  }
  if (search) {
    appliedChips.push({
      key: "search",
      label: `Search: ${search}`,
      onDelete: () => {
        setSearch("");
        setPage(1);
        setSearchParams({});
      },
    });
  }

  const kpis = summary?.kpis;
  const availableClients = summary?.available_clients || [
    "Meridian Logistics",
    "BrightPath Health",
    "Alden Retail Group",
  ];

  const activeFilterCount = appliedChips.filter((c) => c.key !== "search").length;

  return (
    <Stack spacing={2.5}>
      {/* Greeting */}
      <Box>
        <Typography variant="h4">Termination Dashboard</Typography>
        <Typography sx={{ fontSize: "13.5px", color: "#64748B", mt: 0.5 }}>
          Welcome back, Alicia — here&apos;s what&apos;s happening across the termination
          pipeline today.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      {/* 4 KPI Cards */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, 1fr)",
            lg: "repeat(4, 1fr)",
          },
          gap: 1.75,
        }}
      >
        <KPICard
          label="OPEN SERVICE ORDERS"
          value={kpis?.open_service_orders ?? 0}
          subtext={`${kpis?.ai_processing_count ?? 0} AI · ${kpis?.manual_processing_count ?? 0} Manual`}
          icon={<DescriptionOutlinedIcon sx={{ fontSize: 16 }} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
          onClick={clearFilters}
        />
        <KPICard
          label="ACTION REQUIRED"
          value={kpis?.action_required ?? 0}
          subtext={`${kpis?.action_required_high_priority ?? 0} high priority`}
          icon={<WarningAmberOutlinedIcon sx={{ fontSize: 16 }} />}
          iconBg="#FEF2F2"
          iconColor="#DC2626"
          onClick={() => applyInsightFilter("needs_action", "Action Required")}
        />
        <KPICard
          label="APPROVAL PENDING"
          value={kpis?.approval_pending ?? 0}
          subtext={`${kpis?.approval_pending_high_confidence ?? 0} at 80%+ AI confidence`}
          icon={<ScheduleIcon sx={{ fontSize: 16 }} />}
          iconBg="#FEF3C7"
          iconColor="#D97706"
          onClick={() => applyInsightFilter("awaiting_approval", "Approval Pending")}
        />
        <KPICard
          label="REVIEW COMPLETED TODAY"
          value={kpis?.review_completed_today ?? 0}
          subtext={`${kpis?.review_completed_today ?? 0} of ${kpis?.total_service_orders ?? 0} orders closed`}
          icon={<CheckCircleOutlineIcon sx={{ fontSize: 16 }} />}
          iconBg="#DCFCE7"
          iconColor="#16A34A"
          onClick={() => {
            setSelectedStatuses(["Review Completed"]);
            setActiveInsight(null);
            setSelectedConfidences([]);
            setWaitingOnly(false);
            setPage(1);
          }}
        />
      </Box>

      {/* Unified AI Insights + Service Orders Card matching reference layout */}
      <Card elevation={0}>
        {summary && (
          <Box sx={{ px: 2.25, py: 2 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1.5 }}>
              <AutoAwesomeIcon sx={{ color: "#9333EA", fontSize: 16 }} />
              <Typography sx={{ fontSize: "13.5px", fontWeight: 600, color: "#0F172A" }}>
                AI Insights
              </Typography>
            </Stack>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
                gap: 1.75,
              }}
            >
              {summary.insights.map((ins) => {
                const isActive = activeInsight === ins.id;
                return (
                  <Box
                    key={ins.id}
                    onClick={() => applyInsightFilter(ins.id, ins.filter_status)}
                    sx={{
                      p: 2,
                      borderRadius: "8px",
                      cursor: "pointer",
                      border: isActive ? "1.5px solid #2563EB" : `1px solid ${TRINET_BORDER}`,
                      bgcolor: isActive ? "#EFF6FF" : "#FFFFFF",
                      transition: "all 0.15s ease",
                      "&:hover": {
                        borderColor: isActive ? "#2563EB" : "#CBD5E1",
                      },
                    }}
                  >
                    <Typography
                      sx={{ fontSize: "13px", fontWeight: 600, color: "#0F172A", mb: 0.4 }}
                    >
                      {ins.title}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "12px",
                        color: "#64748B",
                        mb: 1.25,
                        minHeight: 34,
                        lineHeight: 1.45,
                      }}
                    >
                      {ins.description}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "#2563EB",
                      }}
                    >
                      {ins.action_label}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}

        {summary && <Divider />}

        {/* Service Orders Toolbar */}
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            display: "flex",
            flexWrap: "wrap",
            gap: 1.5,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
            <Typography sx={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A" }}>
              Service Orders
            </Typography>
            {/* Segmented Pill Toggle */}
            <Box
              sx={{
                display: "inline-flex",
                p: 0.35,
                bgcolor: "#F1F5F9",
                borderRadius: 1.5,
                gap: 0.25,
              }}
            >
              {(
                [
                  {
                    key: "AI",
                    label: "AI Processing",
                    count: kpis?.ai_processing_count ?? 0,
                  },
                  {
                    key: "Manual",
                    label: "Manual Processing",
                    count: kpis?.manual_processing_count ?? 0,
                  },
                ] as const
              ).map((item) => {
                const selected = tab === item.key;
                return (
                  <Box
                    key={item.key}
                    onClick={() => {
                      setTab((prev) => (prev === item.key ? "All" : item.key));
                      setPage(1);
                    }}
                    sx={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.6,
                      px: 1,
                      py: 0.35,
                      borderRadius: 1.1,
                      cursor: "pointer",
                      bgcolor: selected ? "#FFFFFF" : "transparent",
                      boxShadow: selected ? "0 1px 2px rgba(15,23,42,0.06)" : "none",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: "0.7rem",
                        fontWeight: selected ? 600 : 500,
                        color: selected ? "#0F172A" : "#64748B",
                      }}
                    >
                      {item.label}
                    </Typography>
                    <Box
                      sx={{
                        px: 0.55,
                        py: 0.05,
                        borderRadius: 1,
                        bgcolor: selected ? "#EEF2FF" : "#E2E8F0",
                        color: selected ? "#1D4ED8" : "#64748B",
                        fontSize: "0.62rem",
                        fontWeight: 700,
                        lineHeight: 1.4,
                      }}
                    >
                      {item.count}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          </Stack>

          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
            {selectedIds.length > 0 && (
              <Button
                variant="contained"
                size="small"
                disabled={bulkLoading}
                onClick={() => void handleBulkApprove()}
                sx={{ height: 28, fontSize: "0.72rem", px: 1.25 }}
              >
                Mark {selectedIds.length} as Reviewed
              </Button>
            )}

            {/* Status dropdown button (hidden in Kanban view — all statuses are columns) */}
            {viewMode === "table" && (
              <>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<FilterAltOutlinedIcon sx={{ fontSize: "14px !important" }} />}
                  endIcon={<KeyboardArrowDownIcon sx={{ fontSize: "14px !important" }} />}
                  onClick={(e) => setStatusAnchor(e.currentTarget)}
                  sx={{
                    height: 30,
                    fontSize: "12px",
                    fontWeight: 500,
                    px: 1.25,
                    borderColor: selectedStatuses.length > 0 ? "#2563EB" : TRINET_BORDER,
                    color: selectedStatuses.length > 0 ? "#2563EB" : "#334155",
                    bgcolor: selectedStatuses.length > 0 ? "#EFF6FF" : "#FFFFFF",
                  }}
                >
                  {selectedStatuses.length === 1
                    ? selectedStatuses[0] === "Review Completed"
                      ? "Completed"
                      : selectedStatuses[0]
                    : selectedStatuses.length > 1
                      ? `Status (${selectedStatuses.length})`
                      : "Status"}
                </Button>
                <Menu
                  anchorEl={statusAnchor}
                  open={Boolean(statusAnchor)}
                  onClose={() => setStatusAnchor(null)}
                  PaperProps={{
                    sx: {
                      minWidth: 185,
                      mt: 0.75,
                      borderRadius: "10px",
                      border: `1px solid ${TRINET_BORDER}`,
                      boxShadow: "0 10px 25px rgba(15, 23, 42, 0.1)",
                    },
                  }}
                >
                  {STATUS_OPTIONS.map((opt) => {
                    const checked = selectedStatuses.includes(opt.value);
                    return (
                      <MenuItem
                        key={opt.value}
                        onClick={() => {
                          toggleMulti(setSelectedStatuses, opt.value);
                          setWaitingOnly(false);
                          setActiveInsight(null);
                        }}
                        sx={{ fontSize: "12.5px", py: 0.55, px: 1.25 }}
                      >
                        <Checkbox
                          size="small"
                          checked={checked}
                          sx={{
                            p: 0.5,
                            mr: 0.75,
                            color: "#CBD5E1",
                            "&.Mui-checked": { color: "#2563EB" },
                          }}
                        />
                        <Typography sx={{ fontSize: "12.5px", color: "#0F172A" }}>
                          {opt.label}
                        </Typography>
                      </MenuItem>
                    );
                  })}
                </Menu>
              </>
            )}

            {/* Priority dropdown button */}
            <Button
              size="small"
              variant="outlined"
              startIcon={<FilterAltOutlinedIcon sx={{ fontSize: "14px !important" }} />}
              endIcon={<KeyboardArrowDownIcon sx={{ fontSize: "14px !important" }} />}
              onClick={(e) => setPriorityAnchor(e.currentTarget)}
              sx={{
                height: 30,
                fontSize: "12px",
                fontWeight: 500,
                px: 1.25,
                borderColor: selectedPriorities.length > 0 ? "#2563EB" : TRINET_BORDER,
                color: selectedPriorities.length > 0 ? "#2563EB" : "#334155",
                bgcolor: selectedPriorities.length > 0 ? "#EFF6FF" : "#FFFFFF",
              }}
            >
              {selectedPriorities.length === 1
                ? selectedPriorities[0]
                : selectedPriorities.length > 1
                  ? `Priority (${selectedPriorities.length})`
                  : "Priority"}
            </Button>
            <Menu
              anchorEl={priorityAnchor}
              open={Boolean(priorityAnchor)}
              onClose={() => setPriorityAnchor(null)}
              PaperProps={{
                sx: {
                  minWidth: 150,
                  mt: 0.75,
                  borderRadius: "10px",
                  border: `1px solid ${TRINET_BORDER}`,
                  boxShadow: "0 10px 25px rgba(15, 23, 42, 0.1)",
                },
              }}
            >
              {PRIORITY_OPTIONS.map((opt) => {
                const checked = selectedPriorities.includes(opt);
                return (
                  <MenuItem
                    key={opt}
                    onClick={() => toggleMulti(setSelectedPriorities, opt)}
                    sx={{ fontSize: "12.5px", py: 0.55, px: 1.25 }}
                  >
                    <Checkbox
                      size="small"
                      checked={checked}
                      sx={{
                        p: 0.5,
                        mr: 0.75,
                        color: "#CBD5E1",
                        "&.Mui-checked": { color: "#2563EB" },
                      }}
                    />
                    <Typography sx={{ fontSize: "12.5px", color: "#0F172A" }}>
                      {opt}
                    </Typography>
                  </MenuItem>
                );
              })}
            </Menu>

            {/* Multi-facet Filters popover button (exact 2-card left-submenu matching reference Images 1–5) */}
            <Tooltip title="More filters">
              <Badge
                badgeContent={activeFilterCount > 0 ? activeFilterCount : undefined}
                sx={{
                  "& .MuiBadge-badge": {
                    bgcolor: "#2563EB",
                    color: "#FFFFFF",
                    fontSize: "10px",
                    fontWeight: 700,
                    height: 16,
                    minWidth: 16,
                    borderRadius: "999px",
                  },
                }}
              >
                <IconButton
                  size="small"
                  onClick={(e) => {
                    setFiltersAnchor(e.currentTarget);
                    setActiveFilterCategory("status");
                  }}
                  sx={{
                    width: 30,
                    height: 30,
                    border: `1px solid ${activeFilterCount > 0 ? "#2563EB" : TRINET_BORDER}`,
                    bgcolor: activeFilterCount > 0 ? "#EFF6FF" : "#FFFFFF",
                    borderRadius: 1.25,
                    color: activeFilterCount > 0 ? "#2563EB" : "#475569",
                  }}
                >
                  <TuneIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </Badge>
            </Tooltip>
            <Popover
              open={Boolean(filtersAnchor)}
              anchorEl={filtersAnchor}
              onClose={() => {
                setFiltersAnchor(null);
                setActiveFilterCategory(null);
              }}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              PaperProps={{
                sx: {
                  mt: 0.9,
                  bgcolor: "transparent",
                  boxShadow: "none",
                  overflow: "visible",
                },
              }}
            >
              <Stack direction="row" alignItems="flex-start" spacing={1.25}>
                {/* LEFT floating submenu card with checkboxes */}
                {activeFilterCategory && (
                  <Box
                    sx={{
                      width: 196,
                      bgcolor: "#FFFFFF",
                      border: `1px solid ${TRINET_BORDER}`,
                      borderRadius: "10px",
                      boxShadow: "0 12px 28px rgba(15, 23, 42, 0.12)",
                      overflow: "hidden",
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: "12.5px",
                        fontWeight: 600,
                        color: "#0F172A",
                        px: 1.75,
                        py: 1.15,
                        borderBottom: "1px solid #F1F5F9",
                      }}
                    >
                      {activeFilterCategory === "status"
                        ? "Status"
                        : activeFilterCategory === "priority"
                          ? "Priority"
                          : activeFilterCategory === "confidence"
                            ? "AI Confidence"
                            : activeFilterCategory === "client"
                              ? "Client Entity"
                              : activeFilterCategory === "pay_type"
                                ? "Pay Type"
                                : "State"}
                    </Typography>
                    <Box sx={{ py: 0.5, maxHeight: 270, overflowY: "auto" }}>
                      {activeFilterCategory === "status" &&
                        STATUS_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt.value}
                            onClick={() => {
                              toggleMulti(setSelectedStatuses, opt.value);
                              setWaitingOnly(false);
                              setActiveInsight(null);
                            }}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedStatuses.includes(opt.value)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography sx={{ fontSize: "12.5px", color: "#334155" }}>
                              {opt.label}
                            </Typography>
                          </MenuItem>
                        ))}
                      {activeFilterCategory === "priority" &&
                        PRIORITY_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt}
                            onClick={() => toggleMulti(setSelectedPriorities, opt)}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedPriorities.includes(opt)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography sx={{ fontSize: "12.5px", color: "#334155" }}>
                              {opt}
                            </Typography>
                          </MenuItem>
                        ))}
                      {activeFilterCategory === "confidence" &&
                        CONFIDENCE_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt.value}
                            onClick={() => {
                              toggleMulti(setSelectedConfidences, opt.value);
                              setActiveInsight(null);
                            }}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedConfidences.includes(opt.value)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography sx={{ fontSize: "12.5px", color: "#334155" }}>
                              {opt.label}
                            </Typography>
                          </MenuItem>
                        ))}
                      {activeFilterCategory === "client" &&
                        availableClients.map((opt) => (
                          <MenuItem
                            key={opt}
                            onClick={() => toggleMulti(setSelectedClients, opt)}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedClients.includes(opt)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography
                              sx={{
                                fontSize: "12.5px",
                                color: "#334155",
                                whiteSpace: "normal",
                                lineHeight: 1.3,
                              }}
                            >
                              {opt}
                            </Typography>
                          </MenuItem>
                        ))}
                      {activeFilterCategory === "pay_type" &&
                        PAY_TYPE_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt}
                            onClick={() => toggleMulti(setSelectedPayTypes, opt)}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedPayTypes.includes(opt)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography sx={{ fontSize: "12.5px", color: "#334155" }}>
                              {opt}
                            </Typography>
                          </MenuItem>
                        ))}
                      {activeFilterCategory === "state" &&
                        STATE_OPTIONS.map((opt) => (
                          <MenuItem
                            key={opt}
                            onClick={() => toggleMulti(setSelectedStates, opt)}
                            sx={{ py: 0.45, px: 1.25 }}
                          >
                            <Checkbox
                              size="small"
                              checked={selectedStates.includes(opt)}
                              sx={{
                                p: 0.5,
                                mr: 0.75,
                                color: "#CBD5E1",
                                "&.Mui-checked": { color: "#2563EB" },
                              }}
                            />
                            <Typography sx={{ fontSize: "12.5px", color: "#334155" }}>
                              {opt}
                            </Typography>
                          </MenuItem>
                        ))}
                    </Box>
                  </Box>
                )}

                {/* RIGHT main Filters panel */}
                <Box
                  sx={{
                    width: 196,
                    bgcolor: "#FFFFFF",
                    border: `1px solid ${TRINET_BORDER}`,
                    borderRadius: "10px",
                    boxShadow: "0 12px 28px rgba(15, 23, 42, 0.12)",
                    overflow: "hidden",
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{ px: 1.75, py: 1.15, borderBottom: "1px solid #F1F5F9" }}
                  >
                    <Typography sx={{ fontSize: "12.5px", fontWeight: 600, color: "#0F172A" }}>
                      Filters
                    </Typography>
                    <Typography
                      onClick={() => {
                        clearFilters();
                        setFiltersAnchor(null);
                      }}
                      sx={{
                        fontSize: "11.5px",
                        color: "#2563EB",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      Clear all
                    </Typography>
                  </Stack>
                  <Box sx={{ p: 0.75 }}>
                    {(
                      [
                        { key: "status", label: "Status", count: selectedStatuses.length },
                        { key: "priority", label: "Priority", count: selectedPriorities.length },
                        {
                          key: "confidence",
                          label: "AI Confidence",
                          count: selectedConfidences.length,
                        },
                        { key: "client", label: "Client Entity", count: selectedClients.length },
                        { key: "pay_type", label: "Pay Type", count: selectedPayTypes.length },
                        { key: "state", label: "State", count: selectedStates.length },
                      ] as const
                    ).map((cat) => {
                      const isCatActive = activeFilterCategory === cat.key;
                      return (
                        <MenuItem
                          key={cat.key}
                          onMouseEnter={() => setActiveFilterCategory(cat.key)}
                          onClick={() => setActiveFilterCategory(cat.key)}
                          sx={{
                            borderRadius: "6px",
                            py: 0.85,
                            px: 1.25,
                            bgcolor: isCatActive ? "#EFF6FF" : "transparent",
                            color: isCatActive ? "#2563EB" : "#334155",
                            "&:hover": {
                              bgcolor: isCatActive ? "#EFF6FF" : "#F8FAFC",
                            },
                          }}
                        >
                          <ListItemText
                            primary={cat.label}
                            primaryTypographyProps={{
                              fontSize: "12.5px",
                              fontWeight: isCatActive ? 600 : 500,
                              color: isCatActive ? "#2563EB" : "#334155",
                            }}
                          />
                          {cat.count > 0 && (
                            <Typography
                              sx={{
                                fontSize: "11px",
                                fontWeight: 600,
                                color: "#2563EB",
                                mr: 0.5,
                              }}
                            >
                              ({cat.count})
                            </Typography>
                          )}
                          <ChevronRightIcon
                            sx={{
                              fontSize: 15,
                              color: isCatActive ? "#2563EB" : "#94A3B8",
                            }}
                          />
                        </MenuItem>
                      );
                    })}
                  </Box>
                </Box>
              </Stack>
            </Popover>

            {/* View mode toggle (Table vs Kanban) */}
            <Box
              sx={{
                display: "inline-flex",
                border: `1px solid ${TRINET_BORDER}`,
                borderRadius: 1.25,
                overflow: "hidden",
              }}
            >
              <Tooltip title="Table view">
                <IconButton
                  size="small"
                  onClick={() => setViewMode("table")}
                  aria-label="Table view"
                  sx={{
                    borderRadius: 0,
                    width: 28,
                    height: 26,
                    bgcolor: viewMode === "table" ? "#EFF6FF" : "#FFFFFF",
                    color: viewMode === "table" ? TRINET_BLUE : "#64748B",
                  }}
                >
                  <TableRowsOutlinedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </Tooltip>
              <Tooltip title="Kanban view">
                <IconButton
                  size="small"
                  onClick={() => setViewMode("kanban")}
                  aria-label="Kanban view"
                  sx={{
                    borderRadius: 0,
                    width: 28,
                    height: 26,
                    borderLeft: `1px solid ${TRINET_BORDER}`,
                    bgcolor: viewMode === "kanban" ? "#EFF6FF" : "#FFFFFF",
                    color: viewMode === "kanban" ? TRINET_BLUE : "#64748B",
                  }}
                >
                  <ViewKanbanOutlinedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </Tooltip>
            </Box>

            <Tooltip title="New Service Order">
              <Button
                variant="outlined"
                size="small"
                startIcon={<AddIcon sx={{ fontSize: "14px !important" }} />}
                onClick={() => setCreateOpen(true)}
                sx={{
                  height: 28,
                  fontSize: "0.7rem",
                  px: 1,
                  borderColor: TRINET_BORDER,
                  color: "#334155",
                }}
              >
                New
              </Button>
            </Tooltip>
          </Stack>
        </Box>

        {/* Applied filters chip strip matching reference */}
        {appliedChips.length > 0 && (
          <>
            <Divider />
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              flexWrap="wrap"
              sx={{ px: 2.25, py: 1.25, bgcolor: "#FAFBFD" }}
            >
              <Typography sx={{ fontSize: "12px", color: "#475569", fontWeight: 600 }}>
                Applied filters:
              </Typography>
              {appliedChips.map((chip) => (
                <Chip
                  key={chip.key}
                  size="small"
                  label={chip.label}
                  onDelete={chip.onDelete}
                  sx={{
                    height: 26,
                    fontSize: "12px",
                    fontWeight: 600,
                    bgcolor: "#FFFFFF",
                    color: "#0F172A",
                    border: "1px solid #CBD5E1",
                    borderRadius: "999px",
                    "& .MuiChip-deleteIcon": { fontSize: 15, color: "#64748B" },
                  }}
                />
              ))}
              <Typography
                onClick={clearFilters}
                sx={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#2563EB",
                  cursor: "pointer",
                  ml: 0.5,
                }}
              >
                Clear all
              </Typography>
            </Stack>
          </>
        )}

        <Divider />

        {loading && (
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            justifyContent="center"
            sx={{ py: 5 }}
          >
            <CircularProgress size={20} />
            <Typography variant="body2" color="text.secondary">
              Loading service orders...
            </Typography>
          </Stack>
        )}

        {!loading && viewMode === "kanban" && (
          <KanbanBoard orders={allOrdersForKanban} />
        )}

        {!loading && viewMode === "table" && (
          <>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" sx={{ width: 38 }}>
                      <Checkbox
                        size="small"
                        disabled={approvalPendingVisible.length === 0}
                        checked={
                          approvalPendingVisible.length > 0 &&
                          approvalPendingVisible.every((o) => selectedIds.includes(o.id))
                        }
                        onChange={handleToggleSelectAll}
                        sx={{ p: 0.5 }}
                      />
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={sortBy === "so_number"}
                        direction={sortBy === "so_number" ? sortDir : "asc"}
                        onClick={() => handleSort("so_number")}
                      >
                        Service Order
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={sortBy === "employee_name"}
                        direction={sortBy === "employee_name" ? sortDir : "asc"}
                        onClick={() => handleSort("employee_name")}
                      >
                        Employee
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Client Entity</TableCell>
                    <TableCell>State</TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={sortBy === "termination_date"}
                        direction={sortBy === "termination_date" ? sortDir : "asc"}
                        onClick={() => handleSort("termination_date")}
                      >
                        Term Date
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={sortBy === "ai_confidence"}
                        direction={sortBy === "ai_confidence" ? sortDir : "asc"}
                        onClick={() => handleSort("ai_confidence")}
                      >
                        AI Confidence
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Priority</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {orders.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 5 }}>
                        <Typography variant="body2" color="text.secondary">
                          No service orders match the current filters.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {orders.map((order) => (
                    <TableRow key={order.id} hover>
                      <TableCell padding="checkbox">
                        {order.status === "Approval Pending" ? (
                          <Tooltip title="Select for bulk approval">
                            <Checkbox
                              size="small"
                              checked={selectedIds.includes(order.id)}
                              onChange={() => handleToggleRow(order.id)}
                              sx={{ p: 0.5 }}
                            />
                          </Tooltip>
                        ) : (
                          <Box sx={{ width: 26 }} />
                        )}
                      </TableCell>
                      <TableCell>
                        <Typography
                          component={RouterLink}
                          to={`/service-orders/${order.so_number}`}
                          sx={{
                            fontSize: "0.78rem",
                            fontWeight: 600,
                            color: TRINET_BLUE,
                            textDecoration: "none",
                            "&:hover": { textDecoration: "underline" },
                          }}
                        >
                          {order.so_number}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 500, color: "#0F172A" }}>
                        {order.employee_name}
                      </TableCell>
                      <TableCell sx={{ color: "#475569" }}>{order.client_entity}</TableCell>
                      <TableCell sx={{ color: "#475569" }}>{order.state}</TableCell>
                      <TableCell sx={{ color: "#64748B" }}>
                        {formatShortDate(order.termination_date)}
                      </TableCell>
                      <TableCell>
                        <ConfidenceBadge value={order.ai_confidence} />
                      </TableCell>
                      <TableCell>
                        <PriorityDot priority={order.priority} />
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <StatusPill status={order.status} />
                          {order.status === "Pending" &&
                            order.processing_mode === "AI" && (
                              <Tooltip title="Run AI Pipeline">
                                <IconButton
                                  size="small"
                                  disabled={processingSo === order.so_number}
                                  onClick={() => void handleProcessOrder(order.so_number)}
                                  sx={{
                                    width: 22,
                                    height: 22,
                                    bgcolor: "#FEF2F2",
                                    color: TRINET_CRIMSON,
                                    "&:hover": { bgcolor: "#FEE2E2" },
                                  }}
                                >
                                  {processingSo === order.so_number ? (
                                    <CircularProgress size={12} color="inherit" />
                                  ) : (
                                    <PlayArrowIcon sx={{ fontSize: 13 }} />
                                  )}
                                </IconButton>
                              </Tooltip>
                            )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Pagination footer matching Screenshot 1 */}
            <Box
              sx={{
                px: 2,
                py: 1.15,
                display: "flex",
                flexWrap: "wrap",
                gap: 2,
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid #F1F5F9",
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography sx={{ fontSize: "0.7rem", color: "#64748B" }}>
                  Rows per page
                </Typography>
                <Select
                  size="small"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  sx={{ fontSize: "0.72rem", height: 26, borderRadius: 1 }}
                >
                  {[5, 10, 20, 50].map((size) => (
                    <MenuItem key={size} value={size} sx={{ fontSize: "0.74rem" }}>
                      {size}
                    </MenuItem>
                  ))}
                </Select>
              </Stack>

              <Stack direction="row" spacing={1} alignItems="center">
                <Button
                  size="small"
                  variant="outlined"
                  disabled={page <= 1}
                  startIcon={<ChevronLeftIcon sx={{ fontSize: "14px !important" }} />}
                  onClick={() => setPage((p) => p - 1)}
                  sx={{
                    height: 26,
                    fontSize: "0.7rem",
                    px: 1,
                    borderColor: TRINET_BORDER,
                    color: "#334155",
                  }}
                >
                  Prev
                </Button>
                <Typography sx={{ fontSize: "0.7rem", color: "#475569", fontWeight: 500 }}>
                  Page {page} of {totalPages} ({total})
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={page >= totalPages}
                  endIcon={<ChevronRightIcon sx={{ fontSize: "14px !important" }} />}
                  onClick={() => setPage((p) => p + 1)}
                  sx={{
                    height: 26,
                    fontSize: "0.7rem",
                    px: 1,
                    borderColor: TRINET_BORDER,
                    color: "#334155",
                  }}
                >
                  Next
                </Button>
              </Stack>
            </Box>
          </>
        )}
      </Card>

      {/* Recent Activity Feed matching Screenshot 1 */}
      {summary && (
        <Card elevation={0}>
          <CardContent sx={{ p: 2, "&:last-child": { pb: 1.5 } }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 1 }}
            >
              <Typography sx={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A" }}>
                Recent Activity
              </Typography>
              <Typography
                component={RouterLink}
                to="/audit-log"
                sx={{
                  fontSize: "0.7rem",
                  fontWeight: 600,
                  color: TRINET_BLUE,
                  textDecoration: "none",
                }}
              >
                View audit log &rarr;
              </Typography>
            </Stack>
            <Divider />
            <Stack>
              {summary.recent_activity.map((item) => {
                const badge = getActivityBadge(item.event_type);
                return (
                  <Stack
                    key={item.id}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    spacing={1.5}
                    sx={{
                      py: 1.05,
                      borderBottom: "1px solid #F1F5F9",
                      "&:last-child": { borderBottom: 0 },
                    }}
                  >
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                      <AgentAvatar name={item.actor_name} size={26} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          sx={{ fontSize: "0.76rem", fontWeight: 600, color: "#0F172A" }}
                          noWrap
                        >
                          {item.summary}
                        </Typography>
                        <Typography sx={{ fontSize: "0.68rem", color: "#94A3B8" }} noWrap>
                          {item.actor_name}
                          {item.so_number ? ` — ${item.so_number}` : ""}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={1.25} alignItems="center" flexShrink={0}>
                      {badge && (
                        <Chip
                          size="small"
                          label={badge.label}
                          sx={{
                            height: 19,
                            fontSize: "0.64rem",
                            fontWeight: 600,
                            bgcolor: badge.bg,
                            color: badge.fg,
                          }}
                        />
                      )}
                      <Typography sx={{ fontSize: "0.68rem", color: "#94A3B8", minWidth: 62, textAlign: "right" }}>
                        {formatRelativeTime(item.created_at)}
                      </Typography>
                    </Stack>
                  </Stack>
                );
              })}
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* New Service Order Modal */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontSize: "1rem", fontWeight: 700 }}>
          New Termination Service Order
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            {createError && <Alert severity="error">{createError}</Alert>}
            <TextField
              autoFocus
              label="Employee Name"
              size="small"
              fullWidth
              required
              value={newEmployee}
              onChange={(e) => setNewEmployee(e.target.value)}
            />
            <TextField
              label="Client Entity"
              size="small"
              fullWidth
              value={newClient}
              onChange={(e) => setNewClient(e.target.value)}
            />
            <Stack direction="row" spacing={2}>
              <FormControl size="small" fullWidth>
                <InputLabel>State</InputLabel>
                <Select
                  label="State"
                  value={newState}
                  onChange={(e) => setNewState(e.target.value)}
                >
                  {STATE_OPTIONS.map((st) => (
                    <MenuItem key={st} value={st}>
                      {st}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <InputLabel>Termination Type</InputLabel>
                <Select
                  label="Termination Type"
                  value={newType}
                  onChange={(e) =>
                    setNewType(e.target.value as "Voluntary" | "Involuntary" | "Death")
                  }
                >
                  {TERMINATION_TYPE_OPTIONS.map((opt) => (
                    <MenuItem key={opt} value={opt}>
                      {opt}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                label="Hourly Rate ($)"
                type="number"
                size="small"
                fullWidth
                value={newHourlyRate}
                onChange={(e) => setNewHourlyRate(e.target.value)}
              />
              <TextField
                label="Unused PTO Hours"
                type="number"
                size="small"
                fullWidth
                value={newPtoHours}
                onChange={(e) => setNewPtoHours(e.target.value)}
              />
            </Stack>
            <TextField
              label="Client Special Instructions"
              size="small"
              multiline
              rows={2}
              fullWidth
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
            />
            <Stack direction="row" spacing={2} flexWrap="wrap">
              <FormControlLabel
                control={
                  <Switch
                    checked={newOmitPto}
                    onChange={(e) => setNewOmitPto(e.target.checked)}
                  />
                }
                label="Simulate omitted PTO (Net Pay Mismatch)"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={newActiveLoa}
                    onChange={(e) => setNewActiveLoa(e.target.checked)}
                  />
                }
                label="Simulate Active LOA"
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setCreateOpen(false)} disabled={creating} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleCreateOrder()}
            disabled={creating}
          >
            {creating ? "Creating..." : "Create Service Order"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        {toast ? (
          <Alert severity={toast.severity} onClose={() => setToast(null)}>
            {toast.msg}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Stack>
  );
}
