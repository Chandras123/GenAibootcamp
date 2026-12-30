import BoltIcon from "@mui/icons-material/Bolt";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import CircleIcon from "@mui/icons-material/Circle";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import FilterAltOutlinedIcon from "@mui/icons-material/FilterAltOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import ScheduleIcon from "@mui/icons-material/Schedule";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Divider,
  Menu,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { fetchFleetOverview, getFleetStreamUrl } from "../api/trinetApi";
import {
  AgentAvatar,
  formatRelativeTime,
  getActivityBadge,
} from "../components/common/StatusChip";
import { TRINET_BLUE, TRINET_BORDER } from "../theme/theme";
import type { FleetOverview } from "../types/trinet";

interface NetworkNodeDef {
  id: string;
  label: string;
  initials: string;
  bg: string;
  fg: string;
  matchAgent: string;
  defaultSub: string;
  info: string;
}

const WORKER_NODES: NetworkNodeDef[] = [
  {
    id: "validation",
    label: "Validation",
    initials: "VA",
    bg: "#CCFBF1",
    fg: "#0D9488",
    matchAgent: "SO Validation Agent",
    defaultSub: "100% straight-through",
    info: "Validates SO data, hours and leave.",
  },
  {
    id: "compliance",
    label: "Compliance",
    initials: "CA",
    bg: "#FFEDD5",
    fg: "#C2410C",
    matchAgent: "Compliance Agent",
    defaultSub: "Statutory rules",
    info: "Applies state rules and runs the audit.",
  },
  {
    id: "payroll",
    label: "Payroll calculation",
    initials: "PC",
    bg: "#FCE7F3",
    fg: "#BE185D",
    matchAgent: "Payroll Calculation Agent",
    defaultSub: "Decimal math engine",
    info: "Gathers pay inputs and calculates net pay.",
  },
  {
    id: "execution",
    label: "Execution",
    initials: "EA",
    bg: "#DCFCE7",
    fg: "#15803D",
    matchAgent: "Execution Agent",
    defaultSub: "Distribution check",
    info: "Operates HR Prod, Salesforce and payment info.",
  },
];

function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip
      title={text}
      placement="top"
      enterDelay={80}
      componentsProps={{
        tooltip: {
          sx: {
            bgcolor: "#1E1B4B",
            color: "#FFFFFF",
            fontSize: "12px",
            fontWeight: 500,
            lineHeight: 1.4,
            px: 1.5,
            py: 1,
            borderRadius: 1.5,
            maxWidth: 210,
            boxShadow: "0 8px 20px rgba(15, 23, 42, 0.22)",
          },
        },
      }}
    >
      <InfoOutlinedIcon
        onClick={(e) => e.stopPropagation()}
        sx={{
          fontSize: 13,
          color: "#94A3B8",
          cursor: "help",
          verticalAlign: "middle",
          "&:hover": { color: "#475569" },
        }}
      />
    </Tooltip>
  );
}

const TIMEFRAME_LABELS: Record<"today" | "week" | "month", string> = {
  today: "Today",
  week: "This week",
  month: "This month",
};

const TYPE_OPTIONS = [
  { value: "All", label: "All types" },
  { value: "workflow_started", label: "Started" },
  { value: "stage_completed", label: "Completed" },
  { value: "exception_detected", label: "Needs review" },
  { value: "awaiting_final_approval", label: "Ready" },
  { value: "final_approval_completed", label: "Approved" },
  { value: "stage_failed", label: "Flagged" },
];

function FleetKPICard({
  label,
  value,
  subtext,
  icon,
  iconBg,
  iconColor,
}: {
  label: string;
  value: string | number;
  subtext: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
}) {
  return (
    <Card elevation={0}>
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

function formatLatency(ms: number): string {
  if (!ms) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function AgentActivityPage() {
  const [fleet, setFleet] = useState<FleetOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);

  const [timeframe, setTimeframe] = useState<"today" | "week" | "month">("today");
  const [timeframeAnchor, setTimeframeAnchor] = useState<null | HTMLElement>(null);

  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [eventTypeFilter, setEventTypeFilter] = useState<string>("All");
  const [typeAnchor, setTypeAnchor] = useState<null | HTMLElement>(null);
  const [tracesExpanded, setTracesExpanded] = useState(false);

  const loadFleet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchFleetOverview({
        timeframe,
        agent_name: selectedAgent || undefined,
        event_type: eventTypeFilter !== "All" ? eventTypeFilter : undefined,
      });
      setFleet(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent fleet.");
    } finally {
      setLoading(false);
    }
  }, [timeframe, selectedAgent, eventTypeFilter]);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource(getFleetStreamUrl());
    source.addEventListener("connected", () => setStreamConnected(true));
    for (const evt of [
      "activity",
      "agent_started",
      "workflow_status",
      "exception_flagged",
      "approval_completed",
    ]) {
      source.addEventListener(evt, () => {
        void loadFleet();
      });
    }
    source.onerror = () => setStreamConnected(false);
    return () => source.close();
  }, [loadFleet]);

  const toggleNode = (agentName: string) => {
    setSelectedAgent((prev) => (prev === agentName ? null : agentName));
  };

  const getAgentStats = (agentName: string) =>
    fleet?.agents.find((a) => a.agent_name.toLowerCase() === agentName.toLowerCase());

  if (loading && !fleet) {
    return (
      <Stack direction="row" spacing={2} alignItems="center" justifyContent="center" sx={{ py: 10 }}>
        <CircularProgress size={22} />
        <Typography color="text.secondary">Loading agent fleet...</Typography>
      </Stack>
    );
  }

  const s = fleet?.summary;
  const totalInv = s?.total_invocations ?? 0;
  const successRate = s?.success_rate_pct ?? 100;
  const avgHandle = formatLatency(s?.avg_latency_ms ?? 0);
  const escalatedPct = s?.escalated_pct ?? 0;

  // Group activity items into LAST HOUR / EARLIER TODAY / OLDER (Screenshot 10)
  const oneHourAgo = Date.now() - 60 * 60 * 1000;
  const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const activity = fleet?.recent_activity || [];
  const lastHour = activity.filter((ev) => new Date(ev.created_at).getTime() >= oneHourAgo);
  const earlierToday = activity.filter((ev) => {
    const t = new Date(ev.created_at).getTime();
    return t < oneHourAgo && t >= oneDayAgo;
  });
  const older = activity.filter((ev) => new Date(ev.created_at).getTime() < oneDayAgo);

  const renderGroup = (heading: string, items: typeof activity) => {
    if (items.length === 0) return null;
    return (
      <Box key={heading} sx={{ mb: 1.5, "&:last-child": { mb: 0 } }}>
        <Typography
          sx={{
            fontSize: "0.58rem",
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: "#94A3B8",
            mb: 0.75,
            mt: 0.75,
          }}
        >
          {heading}
        </Typography>
        <Stack>
          {items.map((ev) => {
            const badge = getActivityBadge(ev.event_type);
            return (
              <Stack
                key={ev.id}
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1.5}
                sx={{
                  py: 1,
                  borderBottom: "1px solid #F1F5F9",
                  "&:last-child": { borderBottom: 0 },
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                  <AgentAvatar name={ev.actor_name} size={26} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      sx={{ fontSize: "0.75rem", fontWeight: 600, color: "#0F172A" }}
                      noWrap
                    >
                      {ev.summary}
                    </Typography>
                    <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }} noWrap>
                      {ev.actor_name}
                      {ev.so_number ? (
                        <>
                          {" — "}
                          <RouterLink
                            to={`/service-orders/${ev.so_number}`}
                            style={{ color: TRINET_BLUE, textDecoration: "none", fontWeight: 600 }}
                          >
                            {ev.so_number}
                          </RouterLink>
                        </>
                      ) : null}
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1} alignItems="center" flexShrink={0}>
                  {badge && (
                    <Chip
                      size="small"
                      label={badge.label}
                      sx={{
                        height: 18,
                        fontSize: "0.62rem",
                        fontWeight: 600,
                        bgcolor: badge.bg,
                        color: badge.fg,
                      }}
                    />
                  )}
                  <Typography
                    sx={{
                      fontSize: "0.66rem",
                      color: "#94A3B8",
                      minWidth: 58,
                      textAlign: "right",
                    }}
                  >
                    {formatRelativeTime(ev.created_at)}
                  </Typography>
                </Stack>
              </Stack>
            );
          })}
        </Stack>
      </Box>
    );
  };

  const oaStats = getAgentStats("Supervisor Agent");
  const plStats = getAgentStats("Output Validator Agent");

  return (
    <Stack spacing={2}>
      {/* Header matching Screenshots 10, 11, 12 */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h4">Agent Activity</Typography>
          <Typography sx={{ fontSize: "13.5px", color: "#64748B", mt: 0.5 }}>
            Live status across the automation fleet processing terminations.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center">
          <Chip
            size="small"
            icon={
              <CircleIcon
                sx={{
                  fontSize: "8px !important",
                  color: streamConnected ? "#16A34A !important" : "#94A3B8 !important",
                }}
              />
            }
            label={streamConnected ? "Live" : "Polling"}
            variant="outlined"
            sx={{ height: 26, fontSize: "0.68rem", borderColor: TRINET_BORDER }}
          />
          <Box
            onClick={(e) => setTimeframeAnchor(e.currentTarget)}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.6,
              height: 28,
              px: 1.25,
              borderRadius: 1.5,
              border: `1px solid ${TRINET_BORDER}`,
              bgcolor: "#FFFFFF",
              cursor: "pointer",
              fontSize: "0.72rem",
              fontWeight: 500,
              color: "#0F172A",
            }}
          >
            <ScheduleIcon sx={{ fontSize: 13, color: "#64748B" }} />
            <span>{TIMEFRAME_LABELS[timeframe]}</span>
            <KeyboardArrowDownIcon sx={{ fontSize: 14, color: "#64748B" }} />
          </Box>
          <Menu
            anchorEl={timeframeAnchor}
            open={Boolean(timeframeAnchor)}
            onClose={() => setTimeframeAnchor(null)}
            PaperProps={{ sx: { minWidth: 120, border: `1px solid ${TRINET_BORDER}` } }}
          >
            {(["today", "week", "month"] as const).map((tf) => (
              <MenuItem
                key={tf}
                selected={timeframe === tf}
                onClick={() => {
                  setTimeframe(tf);
                  setTimeframeAnchor(null);
                }}
                sx={{ fontSize: "0.75rem", py: 0.65 }}
              >
                {TIMEFRAME_LABELS[tf]}
              </MenuItem>
            ))}
          </Menu>
        </Stack>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {/* 4 KPI Cards matching Screenshots 10 & 11 */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" },
          gap: 1.75,
        }}
      >
        <FleetKPICard
          label={`ACTIONS ${timeframe.toUpperCase()}`}
          value={totalInv}
          subtext={
            selectedAgent
              ? `By ${selectedAgent.replace(" Agent", "").toLowerCase()}`
              : `Across ${s?.registered_agents ?? 6} agents`
          }
          icon={<BoltIcon sx={{ fontSize: 16 }} />}
          iconBg="#F3E8FF"
          iconColor="#9333EA"
        />
        <FleetKPICard
          label="SUCCESS RATE"
          value={`${successRate}%`}
          subtext={selectedAgent ? "Straight-through rate" : "No retries needed"}
          icon={<CheckCircleOutlineIcon sx={{ fontSize: 16 }} />}
          iconBg="#DCFCE7"
          iconColor="#16A34A"
        />
        <FleetKPICard
          label="AVG HANDLE TIME"
          value={avgHandle}
          subtext={selectedAgent ? "Per task" : "Per agent invocation"}
          icon={<ScheduleIcon sx={{ fontSize: 16 }} />}
          iconBg="#EFF6FF"
          iconColor="#2563EB"
        />
        <FleetKPICard
          label="ESCALATED TO HUMAN"
          value={`${escalatedPct}%`}
          subtext={selectedAgent ? "Needs a human" : "Confirmation or exception"}
          icon={<WarningAmberOutlinedIcon sx={{ fontSize: 16 }} />}
          iconBg="#FEF3C7"
          iconColor="#D97706"
        />
      </Box>

      {/* Interactive Agent Network Graph matching Screenshots 10 & 11 */}
      <Card elevation={0}>
        <CardContent sx={{ p: 2.25 }}>
          <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "#0F172A", mb: 1.5 }}>
            Agent network
          </Typography>

          <Box sx={{ width: "100%", overflowX: "auto" }}>
            <Box sx={{ minWidth: 720, position: "relative", pt: 1, pb: 1 }}>
              {/* Top Tier: Orchestrator ↔ Planner */}
              <Stack
                direction="row"
                justifyContent="center"
                alignItems="center"
                spacing={0}
                sx={{ position: "relative", zIndex: 2 }}
              >
                {/* Orchestrator */}
                <Box
                  onClick={() => toggleNode("Supervisor Agent")}
                  sx={{
                    width: 145,
                    p: 1.25,
                    borderRadius: 2,
                    textAlign: "center",
                    cursor: "pointer",
                    bgcolor: selectedAgent === "Supervisor Agent" ? "#F3F4F6" : "transparent",
                    transition: "background-color 0.15s ease",
                    "&:hover": { bgcolor: "#F8FAFC" },
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      bgcolor: "#EDE9FE",
                      color: "#7C3AED",
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 700,
                      fontSize: "0.88rem",
                      mx: "auto",
                      mb: 0.75,
                    }}
                  >
                    OA
                  </Box>
                  <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                    <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "#0F172A" }}>
                      Orchestrator
                    </Typography>
                    <InfoTip text="Controls all the agents and assigns each task." />
                  </Stack>
                  <Typography sx={{ fontSize: "0.62rem", color: "#64748B" }}>
                    <b>{oaStats?.calls ?? totalInv}</b> assigned &middot;{" "}
                    <b>{formatLatency(oaStats?.avg_latency_ms ?? s?.avg_latency_ms ?? 0)}</b>
                  </Typography>
                  <Typography sx={{ fontSize: "0.6rem", color: "#94A3B8" }}>
                    {oaStats?.success_rate_pct ?? successRate}% first-pass
                  </Typography>
                </Box>

                {/* Bidirectional curved arrows between OA and PL */}
                <Box sx={{ width: 120, height: 64, position: "relative", mt: -2 }}>
                  <svg viewBox="0 0 120 64" width="120" height="64" style={{ overflow: "visible" }}>
                    <defs>
                      <marker id="arrowPurple" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                        <path d="M0,0 L6,3 L0,6" fill="none" stroke="#8B5CF6" strokeWidth="1.2" />
                      </marker>
                      <marker id="arrowBlue" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                        <path d="M0,0 L6,3 L0,6" fill="none" stroke="#3B82F6" strokeWidth="1.2" />
                      </marker>
                    </defs>
                    <path
                      d="M 4 22 Q 60 -2 116 22"
                      fill="none"
                      stroke="#8B5CF6"
                      strokeWidth="1.25"
                      markerEnd="url(#arrowBlue)"
                    />
                    <text x="60" y="6" textAnchor="middle" fontSize="8.5" fill="#64748B">
                      asks for plan
                    </text>
                    <path
                      d="M 116 42 Q 60 66 4 42"
                      fill="none"
                      stroke="#A855F7"
                      strokeWidth="1.25"
                      markerEnd="url(#arrowPurple)"
                    />
                    <text x="60" y="61" textAnchor="middle" fontSize="8.5" fill="#64748B">
                      returns plan
                    </text>
                  </svg>
                </Box>

                {/* Planner / Output Validator */}
                <Box
                  onClick={() => toggleNode("Output Validator Agent")}
                  sx={{
                    width: 145,
                    p: 1.25,
                    borderRadius: 2,
                    textAlign: "center",
                    cursor: "pointer",
                    bgcolor:
                      selectedAgent === "Output Validator Agent" ? "#F3F4F6" : "transparent",
                    transition: "background-color 0.15s ease",
                    "&:hover": { bgcolor: "#F8FAFC" },
                  }}
                >
                  <Box
                    sx={{
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                      bgcolor: "#E0F2FE",
                      color: "#0284C7",
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 700,
                      fontSize: "0.8rem",
                      mx: "auto",
                      mb: 0.75,
                    }}
                  >
                    PL
                  </Box>
                  <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                    <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "#0F172A" }}>
                      Planner
                    </Typography>
                    <InfoTip text="Plans out each task and updates the orchestrator." />
                  </Stack>
                  <Typography sx={{ fontSize: "0.62rem", color: "#64748B" }}>
                    <b>{plStats?.calls ?? 0}</b> plans &middot;{" "}
                    <b>{formatLatency(plStats?.avg_latency_ms ?? 0)}</b> avg
                  </Typography>
                  <Typography sx={{ fontSize: "0.6rem", color: "#94A3B8" }}>
                    {plStats?.success_rate_pct ?? 100}% accepted
                  </Typography>
                </Box>
              </Stack>

              {/* Branching SVG curves down from Orchestrator to 4 workers */}
              <Box sx={{ width: "100%", height: 56, position: "relative", my: -0.5 }}>
                <svg viewBox="0 0 1000 60" preserveAspectRatio="none" width="100%" height="56">
                  {[125, 375, 625, 875].map((targetX, i) => (
                    <g key={targetX}>
                      <path
                        d={`M 445 0 C 445 30, ${targetX} 18, ${targetX} 58`}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="1.5"
                      />
                      <circle
                        cx={(445 + targetX) / 2 + (i < 2 ? -20 : 20)}
                        cy={28}
                        r="3"
                        fill="#8B5CF6"
                      />
                    </g>
                  ))}
                </svg>
              </Box>

              {/* Worker Agent Row */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 2,
                }}
              >
                {WORKER_NODES.map((node) => {
                  const st = getAgentStats(node.matchAgent);
                  const isSelected = selectedAgent === node.matchAgent;
                  return (
                    <Box
                      key={node.id}
                      onClick={() => toggleNode(node.matchAgent)}
                      sx={{
                        p: 1.75,
                        borderRadius: 2,
                        textAlign: "center",
                        cursor: "pointer",
                        bgcolor: isSelected ? "#FFFFFF" : "transparent",
                        border: isSelected ? `1.5px solid ${node.fg}` : "1.5px solid transparent",
                        transition: "all 0.15s ease",
                        "&:hover": { bgcolor: isSelected ? "#FFFFFF" : "#F8FAFC" },
                      }}
                    >
                      <Box
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: "50%",
                          bgcolor: node.bg,
                          color: node.fg,
                          display: "grid",
                          placeItems: "center",
                          fontWeight: 700,
                          fontSize: "0.74rem",
                          mx: "auto",
                          mb: 0.75,
                        }}
                      >
                        {node.initials}
                      </Box>
                      <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                        <Typography sx={{ fontSize: "0.74rem", fontWeight: 700, color: "#0F172A" }}>
                          {node.label}
                        </Typography>
                        <InfoTip text={node.info} />
                      </Stack>
                      <Typography sx={{ fontSize: "0.62rem", color: "#64748B", mt: 0.2 }}>
                        <b>{st?.calls ?? 0}</b> tasks &middot;{" "}
                        <b>{formatLatency(st?.avg_latency_ms ?? 0)}</b> avg
                      </Typography>
                      <Typography sx={{ fontSize: "0.6rem", color: "#94A3B8" }}>
                        {st ? `${st.success_rate_pct ?? 100}% straight-through` : node.defaultSub}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </Box>
        </CardContent>
      </Card>

      {/* Fleet Activity Feed Card matching Screenshots 10 & 11 */}
      <Card elevation={0}>
        <CardContent sx={{ p: 2.25 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography sx={{ fontSize: "0.84rem", fontWeight: 700, color: "#0F172A" }}>
              Fleet Activity Feed
            </Typography>
            <Box
              onClick={(e) => setTypeAnchor(e.currentTarget)}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                height: 26,
                px: 1,
                borderRadius: 1.25,
                border: `1px solid ${eventTypeFilter !== "All" ? TRINET_BLUE : TRINET_BORDER}`,
                bgcolor: eventTypeFilter !== "All" ? "#EFF6FF" : "#FFFFFF",
                color: eventTypeFilter !== "All" ? TRINET_BLUE : "#334155",
                cursor: "pointer",
                fontSize: "0.68rem",
                fontWeight: 500,
              }}
            >
              <FilterAltOutlinedIcon sx={{ fontSize: 13 }} />
              <span>
                {eventTypeFilter !== "All"
                  ? TYPE_OPTIONS.find((t) => t.value === eventTypeFilter)?.label || "Type"
                  : "Type"}
              </span>
              <KeyboardArrowDownIcon sx={{ fontSize: 13 }} />
            </Box>
            <Menu
              anchorEl={typeAnchor}
              open={Boolean(typeAnchor)}
              onClose={() => setTypeAnchor(null)}
              PaperProps={{ sx: { minWidth: 145, border: `1px solid ${TRINET_BORDER}` } }}
            >
              {TYPE_OPTIONS.map((opt) => (
                <MenuItem
                  key={opt.value}
                  selected={eventTypeFilter === opt.value}
                  onClick={() => {
                    setEventTypeFilter(opt.value);
                    setTypeAnchor(null);
                  }}
                  sx={{ fontSize: "0.74rem", py: 0.65 }}
                >
                  {opt.label}
                </MenuItem>
              ))}
            </Menu>
          </Stack>

          {(selectedAgent || eventTypeFilter !== "All") && (
            <Stack direction="row" spacing={0.85} alignItems="center" flexWrap="wrap" sx={{ mb: 1.25 }}>
              <Typography sx={{ fontSize: "0.66rem", color: "#64748B" }}>
                Applied filters:
              </Typography>
              {selectedAgent && (
                <Chip
                  size="small"
                  label={`Agent: ${selectedAgent}`}
                  onDelete={() => setSelectedAgent(null)}
                  sx={{
                    height: 21,
                    fontSize: "0.66rem",
                    bgcolor: "#F1F5F9",
                    borderRadius: "999px",
                  }}
                />
              )}
              {eventTypeFilter !== "All" && (
                <Chip
                  size="small"
                  label={`Type: ${TYPE_OPTIONS.find((t) => t.value === eventTypeFilter)?.label || eventTypeFilter}`}
                  onDelete={() => setEventTypeFilter("All")}
                  sx={{
                    height: 21,
                    fontSize: "0.66rem",
                    bgcolor: "#F1F5F9",
                    borderRadius: "999px",
                  }}
                />
              )}
            </Stack>
          )}

          <Divider />

          {activity.length === 0 ? (
            <Typography sx={{ fontSize: "0.76rem", color: "#94A3B8", textAlign: "center", py: 4 }}>
              No fleet events match the selected filters.
            </Typography>
          ) : (
            <Box sx={{ mt: 1 }}>
              {renderGroup("LAST HOUR", lastHour)}
              {renderGroup("EARLIER TODAY", earlierToday)}
              {renderGroup("OLDER", older)}
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Collapsible Correlated Traces Table (preserves full observability telemetry) */}
      {fleet && (
        <Card elevation={0}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            onClick={() => setTracesExpanded((v) => !v)}
            sx={{ px: 2.25, py: 1.5, cursor: "pointer" }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
                Correlated Traces (PII-Redacted)
              </Typography>
              <Chip
                size="small"
                label={`${fleet.traces.length} · ${s?.total_tokens.toLocaleString() ?? 0} tokens · $${(s?.total_cost_usd ?? 0).toFixed(4)}`}
                sx={{ height: 19, fontSize: "0.64rem", bgcolor: "#F1F5F9", color: "#475569" }}
              />
            </Stack>
            {tracesExpanded ? (
              <ExpandLessIcon sx={{ fontSize: 18, color: "#64748B" }} />
            ) : (
              <ExpandMoreIcon sx={{ fontSize: 18, color: "#64748B" }} />
            )}
          </Stack>
          <Collapse in={tracesExpanded}>
            <Divider />
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Trace ID</TableCell>
                    <TableCell>Order</TableCell>
                    <TableCell>Agent</TableCell>
                    <TableCell>Prompt Summary</TableCell>
                    <TableCell align="right">Latency</TableCell>
                    <TableCell align="right">Tokens</TableCell>
                    <TableCell align="right">Cost</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {fleet.traces.slice(0, 20).map((t) => (
                    <TableRow key={t.id} hover>
                      <TableCell sx={{ fontFamily: "monospace", fontSize: "0.7rem" }}>
                        {t.trace_id}
                      </TableCell>
                      <TableCell>
                        {t.so_number && t.so_number !== "N/A" ? (
                          <RouterLink
                            to={`/service-orders/${t.so_number}`}
                            style={{ color: TRINET_BLUE, textDecoration: "none", fontWeight: 600 }}
                          >
                            {t.so_number}
                          </RouterLink>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>{t.agent_name}</TableCell>
                      <TableCell sx={{ maxWidth: 320, color: "text.secondary", fontSize: "0.74rem" }}>
                        {t.prompt_summary}
                      </TableCell>
                      <TableCell align="right">{t.latency_ms} ms</TableCell>
                      <TableCell align="right">{t.total_tokens}</TableCell>
                      <TableCell align="right">${t.cost_usd.toFixed(5)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Collapse>
        </Card>
      )}
    </Stack>
  );
}
