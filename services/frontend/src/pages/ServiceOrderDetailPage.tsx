import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckIcon from "@mui/icons-material/Check";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  approveServiceOrder,
  downloadServiceOrderExport,
  fetchServiceOrderDetail,
  processServiceOrder,
  reopenExceptionFlag,
  resolveExceptionFlag,
} from "../api/trinetApi";
import { formatShortDate, StatusPill } from "../components/common/StatusChip";
import { TRINET_BLUE, TRINET_BORDER, TRINET_CRIMSON, TRINET_CRIMSON_DARK } from "../theme/theme";
import type { ExceptionFlagItem, ServiceOrderDetail } from "../types/trinet";

function currency(value: number) {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function ServiceOrderDetailPage() {
  const { soNumber } = useParams<{ soNumber: string }>();
  const [detail, setDetail] = useState<ServiceOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Expanded accordion stages
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const flagRef = useRef<HTMLDivElement | null>(null);

  // Export menu
  const [exportAnchor, setExportAnchor] = useState<null | HTMLElement>(null);

  // Source evidence drawer/modal
  const [sourcePreview, setSourcePreview] = useState<string | null>(null);

  // Inline note/edit preview on recommended row
  const [editingFlagId, setEditingFlagId] = useState<number | null>(null);
  const [editedNetPay, setEditedNetPay] = useState<string>("");

  // Mandatory rationale dialog for HITL #1 (Accept/Decline/Revert)
  const [activeFlag, setActiveFlag] = useState<ExceptionFlagItem | null>(null);
  const [decisionType, setDecisionType] = useState<"accept" | "decline" | "reopen">("accept");
  const [rationale, setRationale] = useState("");
  const [rationaleError, setRationaleError] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    msg: string;
    severity: "success" | "error" | "info";
  } | null>(null);

  const loadDetail = useCallback(async () => {
    if (!soNumber) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchServiceOrderDetail(soNumber);
      setDetail(data);
      const initialExpanded: Record<string, boolean> = {};
      for (const stage of data.stages) {
        const hasOpen = stage.flags.some((f) => f.status === "open");
        if (hasOpen || stage.stage === "so_validation") {
          initialExpanded[stage.stage] = hasOpen || data.open_flags_count === 0;
        }
      }
      setExpandedStages(initialExpanded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load service order.");
    } finally {
      setLoading(false);
    }
  }, [soNumber]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const toggleStage = (stageKey: string) => {
    setExpandedStages((prev) => ({ ...prev, [stageKey]: !prev[stageKey] }));
  };

  const scrollToIssue = () => {
    if (!detail) return;
    const flaggedStage = detail.stages.find((s) => s.flags.some((f) => f.status === "open"));
    if (flaggedStage) {
      setExpandedStages((prev) => ({ ...prev, [flaggedStage.stage]: true }));
    }
    window.setTimeout(() => {
      flagRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 100);
  };

  const handleRunPipeline = async (isRerun = false) => {
    if (!soNumber) return;
    setActionBusy(true);
    try {
      const res = await processServiceOrder(soNumber, { is_rerun: isRerun, run_sync: true });
      setToast({
        msg: `Pipeline finished → ${res.service_order_status}`,
        severity: res.service_order_status === "Action Required" ? "info" : "success",
      });
      await loadDetail();
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Failed to run pipeline.",
        severity: "error",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenFlagDialog = (
    flag: ExceptionFlagItem,
    decision: "accept" | "decline" | "reopen",
  ) => {
    setActiveFlag(flag);
    setDecisionType(decision);
    setRationale("");
    setRationaleError(null);
  };

  const handleSubmitFlagDecision = async () => {
    if (!activeFlag) return;
    if (rationale.trim().length < 5) {
      setRationaleError("Please enter a rationale (at least 5 characters).");
      return;
    }
    setActionBusy(true);
    setRationaleError(null);
    try {
      if (decisionType === "reopen") {
        const res = await reopenExceptionFlag(activeFlag.id, {
          rationale: rationale.trim(),
        });
        setActiveFlag(null);
        setToast({
          msg: `Decision reverted. Flag reopened & stage rerun → ${res.rerun.status}.`,
          severity: "info",
        });
      } else {
        const res = await resolveExceptionFlag(activeFlag.id, {
          decision: decisionType,
          rationale: rationale.trim(),
        });
        setActiveFlag(null);
        setToast({
          msg: res.rerun
            ? `Flag ${decisionType}ed. Affected agents rerun → ${res.rerun.status}.`
            : `Flag ${decisionType}ed. Resolve remaining flags to continue.`,
          severity: "success",
        });
      }
      await loadDetail();
    } catch (err) {
      setRationaleError(
        err instanceof Error ? err.message : "Failed to submit decision.",
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!soNumber) return;
    setActionBusy(true);
    try {
      await approveServiceOrder(soNumber);
      setToast({
        msg: `${soNumber} marked as Reviewed. Ready for read-only export.`,
        severity: "success",
      });
      await loadDetail();
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Failed to approve service order.",
        severity: "error",
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleExport = async (format: "json" | "doc" | "pdf") => {
    setExportAnchor(null);
    if (!soNumber) return;
    try {
      await downloadServiceOrderExport(soNumber, format);
      setToast({
        msg: `Downloaded ${format.toUpperCase()} package (read-only / non-posting).`,
        severity: "success",
      });
      await loadDetail();
    } catch (err) {
      setToast({
        msg: err instanceof Error ? err.message : "Export failed.",
        severity: "error",
      });
    }
  };

  if (loading) {
    return (
      <Stack direction="row" spacing={2} alignItems="center" justifyContent="center" sx={{ py: 10 }}>
        <CircularProgress size={22} />
        <Typography color="text.secondary">Loading service order details...</Typography>
      </Stack>
    );
  }

  if (error || !detail) {
    return (
      <Stack spacing={2}>
        <Button component={RouterLink} to="/" startIcon={<ArrowBackIcon />} sx={{ alignSelf: "flex-start" }}>
          Back to Dashboard
        </Button>
        <Alert severity="error">{error || "Service order not found."}</Alert>
      </Stack>
    );
  }

  const so = detail.service_order;
  const calc = detail.payroll_calculation;
  const canExport = so.status === "Approval Pending" || so.status === "Review Completed";
  const openFlags = detail.stages.flatMap((s) => s.flags).filter((f) => f.status === "open");
  const totalSteps = detail.stages.reduce((acc, s) => acc + s.steps.length, 0);
  const canApprove = so.status === "Approval Pending";

  return (
    <Stack spacing={2}>
      {/* Top Header matching Screenshots 2 & 4 */}
      <Stack
        direction={{ xs: "column", md: "row" }}
        justifyContent="space-between"
        alignItems={{ md: "center" }}
        spacing={1.5}
      >
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <IconButton
              component={RouterLink}
              to="/"
              size="small"
              aria-label="Back to Dashboard"
              sx={{ color: "#475569", ml: -0.75 }}
            >
              <ArrowBackIcon sx={{ fontSize: 18 }} />
            </IconButton>
            <Typography sx={{ fontSize: "1.05rem", fontWeight: 700, color: "#0F172A" }}>
              {so.so_number}
            </Typography>
            <StatusPill status={so.status} />
          </Stack>
          <Typography
            sx={{ fontSize: "0.72rem", color: "#64748B", mt: 0.35, ml: 3.5 }}
          >
            Employee: <b style={{ color: "#0F172A" }}>{so.employee_name}</b>
            &nbsp;&nbsp;Client Entity: <b style={{ color: "#0F172A" }}>{so.client_entity}</b>
            &nbsp;&nbsp;State: <b style={{ color: "#0F172A" }}>{so.state}</b>
            &nbsp;&nbsp;Reason: <b style={{ color: "#0F172A" }}>{so.termination_type}</b>
            &nbsp;&nbsp;Term Date: <b style={{ color: "#0F172A" }}>{formatShortDate(so.termination_date)}</b>
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
          {so.processing_mode === "AI" && so.status === "Pending" && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<PlayArrowIcon sx={{ fontSize: "15px !important" }} />}
              disabled={actionBusy}
              onClick={() => void handleRunPipeline(false)}
              sx={{
                height: 30,
                fontSize: "0.74rem",
                borderColor: TRINET_BORDER,
                color: "#0F172A",
              }}
            >
              Run AI
            </Button>
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<DownloadIcon sx={{ fontSize: "15px !important" }} />}
            disabled={!canExport}
            onClick={(e) => setExportAnchor(e.currentTarget)}
            sx={{
              height: 30,
              fontSize: "0.74rem",
              borderColor: TRINET_BORDER,
              color: "#334155",
            }}
          >
            Export
          </Button>
          <Menu
            anchorEl={exportAnchor}
            open={Boolean(exportAnchor)}
            onClose={() => setExportAnchor(null)}
            PaperProps={{ sx: { border: `1px solid ${TRINET_BORDER}` } }}
          >
            <MenuItem onClick={() => void handleExport("json")} sx={{ fontSize: "0.78rem" }}>
              JSON (Read-Only)
            </MenuItem>
            <MenuItem onClick={() => void handleExport("doc")} sx={{ fontSize: "0.78rem" }}>
              DOC / Word (Non-Posting)
            </MenuItem>
            <MenuItem onClick={() => void handleExport("pdf")} sx={{ fontSize: "0.78rem" }}>
              PDF Compliance Package
            </MenuItem>
          </Menu>
          <Button
            variant="contained"
            size="small"
            startIcon={<CheckIcon sx={{ fontSize: "14px !important" }} />}
            disabled={!canApprove || actionBusy}
            onClick={() => void handleApprove()}
            sx={{
              height: 30,
              fontSize: "0.74rem",
              px: 1.5,
              bgcolor: TRINET_CRIMSON,
              "&:hover": { bgcolor: TRINET_CRIMSON_DARK },
              "&.Mui-disabled": {
                bgcolor: "#E99A9A",
                color: "#FFFFFF",
              },
            }}
          >
            Mark as Reviewed
          </Button>
        </Stack>
      </Stack>

      {/* AI Summary Banner matching Screenshots 2 & 4 */}
      <Card
        elevation={0}
        sx={{
          borderColor: openFlags.length > 0 ? "#FDBA74" : "#E5D5C5",
          bgcolor: openFlags.length > 0 ? "#FFFBF5" : "#FFFDFA",
        }}
      >
        <CardContent sx={{ py: 1.35, px: 2, "&:last-child": { pb: 1.35 } }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <AutoAwesomeIcon sx={{ color: "#EA580C", fontSize: 15 }} />
            <Box>
              {openFlags.length > 0 ? (
                <>
                  <Typography sx={{ fontSize: "0.76rem", color: "#0F172A" }}>
                    AI analyzed <b>{totalSteps || detail.stages.length} steps</b> for this case and
                    flagged <b>{openFlags.length} {openFlags.length === 1 ? "issue" : "issues"}</b>{" "}
                    that {openFlags.length === 1 ? "needs" : "need"} your attention:{" "}
                    <b>{openFlags.map((f) => f.category).join(", ")}</b>.
                  </Typography>
                  <Button
                    size="small"
                    endIcon={<ArrowDownwardIcon sx={{ fontSize: "12px !important" }} />}
                    onClick={scrollToIssue}
                    sx={{
                      p: 0,
                      mt: 0.25,
                      minWidth: 0,
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      color: TRINET_BLUE,
                    }}
                  >
                    Review issue
                  </Button>
                </>
              ) : (
                <Typography sx={{ fontSize: "0.76rem", color: "#0F172A" }}>
                  AI analyzed <b>{totalSteps || detail.stages.length} steps</b> for this case —{" "}
                  <b>no issues found</b>.
                </Typography>
              )}
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {/* PROCESS STEPS vertical timeline card matching Screenshots 2 & 4 */}
      <Card elevation={0}>
        <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 } }}>
          <Typography
            sx={{
              fontSize: "0.62rem",
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "#64748B",
              mb: 1.5,
            }}
          >
            PROCESS STEPS
          </Typography>

          <Box sx={{ position: "relative" }}>
            {detail.stages.map((stage, idx) => {
              const hasOpenFlag = stage.flags.some((f) => f.status === "open");
              const isExpanded = Boolean(expandedStages[stage.stage]);
              const isLast = idx === detail.stages.length - 1;
              const isCompleted = stage.status === "completed";

              return (
                <Box
                  key={stage.stage}
                  sx={{ position: "relative", pb: isLast ? 0 : 1.5 }}
                >
                  {/* Vertical connecting line */}
                  {!isLast && (
                    <Box
                      sx={{
                        position: "absolute",
                        left: 9,
                        top: 22,
                        bottom: 0,
                        width: "1.5px",
                        bgcolor: "#E2E8F0",
                      }}
                    />
                  )}

                  {/* Stage header row */}
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    onClick={() => toggleStage(stage.stage)}
                    sx={{
                      cursor: "pointer",
                      py: 0.5,
                      borderRadius: 1,
                      "&:hover": { bgcolor: "#FAFBFD" },
                    }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      {/* Node circle */}
                      {isCompleted ? (
                        <Box
                          sx={{
                            width: 20,
                            height: 20,
                            borderRadius: "50%",
                            bgcolor: "#DCFCE7",
                            color: "#16A34A",
                            display: "grid",
                            placeItems: "center",
                            flexShrink: 0,
                            mt: 0.15,
                            zIndex: 1,
                          }}
                        >
                          <CheckIcon sx={{ fontSize: 13 }} />
                        </Box>
                      ) : hasOpenFlag ? (
                        <Box
                          sx={{
                            width: 20,
                            height: 20,
                            borderRadius: "50%",
                            bgcolor: "#F59E0B",
                            color: "#FFFFFF",
                            display: "grid",
                            placeItems: "center",
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            flexShrink: 0,
                            mt: 0.15,
                            zIndex: 1,
                          }}
                        >
                          {idx + 1}
                        </Box>
                      ) : (
                        <Box
                          sx={{
                            width: 20,
                            height: 20,
                            borderRadius: "50%",
                            bgcolor: "#F1F5F9",
                            border: "1.5px solid #CBD5E1",
                            color: "#64748B",
                            display: "grid",
                            placeItems: "center",
                            fontSize: "0.65rem",
                            fontWeight: 700,
                            flexShrink: 0,
                            mt: 0.15,
                            zIndex: 1,
                          }}
                        >
                          {idx + 1}
                        </Box>
                      )}

                      <Box>
                        <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
                          {stage.label}
                        </Typography>
                        <Typography sx={{ fontSize: "0.68rem", color: "#64748B" }}>
                          {stage.summary}
                        </Typography>
                      </Box>
                    </Stack>

                    <Stack direction="row" spacing={1} alignItems="center">
                      {hasOpenFlag && (
                        <Chip
                          size="small"
                          label="Needs Your Review"
                          sx={{
                            height: 20,
                            fontSize: "0.64rem",
                            fontWeight: 700,
                            bgcolor: "#FEF3C7",
                            color: "#B45309",
                          }}
                        />
                      )}
                      {stage.duration_ms > 0 && !hasOpenFlag && (
                        <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                          {stage.duration_ms}ms
                        </Typography>
                      )}
                      {isExpanded ? (
                        <ExpandLessIcon sx={{ fontSize: 16, color: "#94A3B8" }} />
                      ) : (
                        <ExpandMoreIcon sx={{ fontSize: 16, color: "#94A3B8" }} />
                      )}
                    </Stack>
                  </Stack>

                  {/* Expanded nested substeps + inline AI FLAGGED ISSUE card */}
                  <Collapse in={isExpanded}>
                    <Box sx={{ pl: 4.5, pt: 1, pb: 0.5 }}>
                      {stage.steps.length > 0 && (
                        <Stack spacing={1.1} sx={{ mb: stage.flags.length > 0 ? 1.75 : 0 }}>
                          {stage.steps.map((step) => {
                            const flagged = step.status === "flagged";
                            const stepTime = new Date(step.created_at).toLocaleTimeString("en-US", {
                              hour12: true,
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            });
                            return (
                              <Stack
                                key={step.id}
                                direction="row"
                                justifyContent="space-between"
                                alignItems="flex-start"
                                spacing={1}
                              >
                                <Stack direction="row" spacing={1} alignItems="flex-start">
                                  {flagged ? (
                                    <PriorityHighIcon
                                      sx={{ color: "#EA580C", fontSize: 14, mt: 0.25 }}
                                    />
                                  ) : (
                                    <CheckIcon
                                      sx={{ color: "#16A34A", fontSize: 13, mt: 0.3 }}
                                    />
                                  )}
                                  <Box>
                                    <Typography
                                      sx={{
                                        fontSize: "0.75rem",
                                        fontWeight: flagged ? 600 : 500,
                                        color: "#0F172A",
                                      }}
                                    >
                                      {step.title}
                                    </Typography>
                                    <Typography sx={{ fontSize: "0.64rem", color: "#94A3B8" }}>
                                      {stepTime} &nbsp;{step.source_system} &nbsp;&middot;&nbsp;{" "}
                                      {step.agent_name}
                                    </Typography>
                                  </Box>
                                </Stack>
                                {step.details && (
                                  <Tooltip title={step.details}>
                                    <ChevronRightIcon
                                      sx={{ fontSize: 14, color: "#CBD5E1", mt: 0.25 }}
                                    />
                                  </Tooltip>
                                )}
                              </Stack>
                            );
                          })}
                        </Stack>
                      )}

                      {/* Inline AI FLAGGED ISSUE card matching Screenshot 2 */}
                      {stage.flags.map((flag) => {
                        const isOpen = flag.status === "open";
                        const isNetPay = flag.category.toLowerCase().includes("net pay");
                        return (
                          <Box
                            key={flag.id}
                            ref={isOpen ? flagRef : undefined}
                            sx={{
                              borderRadius: 2,
                              border: `1px solid ${isOpen ? "#FCD34D" : TRINET_BORDER}`,
                              bgcolor: isOpen ? "#FFFBEB" : "#F8FAFC",
                              p: 2,
                              mt: 1,
                            }}
                          >
                            <Stack
                              direction="row"
                              spacing={1}
                              alignItems="center"
                              flexWrap="wrap"
                              sx={{ mb: 0.75 }}
                            >
                              <Chip
                                size="small"
                                label={
                                  isOpen
                                    ? "AI FLAGGED ISSUE"
                                    : `RESOLVED: ${flag.status.toUpperCase()}`
                                }
                                sx={{
                                  height: 19,
                                  fontSize: "0.6rem",
                                  fontWeight: 700,
                                  letterSpacing: "0.04em",
                                  bgcolor: isOpen ? "#FEF3C7" : "#DCFCE7",
                                  color: isOpen ? "#92400E" : "#15803D",
                                  borderRadius: 1,
                                }}
                              />
                              <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "#0F172A" }}>
                                {flag.title}
                              </Typography>
                            </Stack>

                            <Typography sx={{ fontSize: "0.73rem", color: "#475569", mb: 1.5 }}>
                              {flag.description}
                            </Typography>

                            {/* Inner comparison table matching Screenshot 2 */}
                            {flag.evidence.length > 0 && (
                              <Box
                                sx={{
                                  bgcolor: "#FFFFFF",
                                  border: `1px solid ${TRINET_BORDER}`,
                                  borderRadius: 1.5,
                                  overflow: "hidden",
                                  mb: 1.5,
                                }}
                              >
                                <Table size="small">
                                  <TableBody>
                                    {flag.evidence.map((ev, eIdx) => {
                                      const isRec = ev.tag === "Recommended";
                                      const isMismatch =
                                        ev.tag === "Mismatch" ||
                                        ev.tag === "Error" ||
                                        ev.tag === "Flagged";
                                      return (
                                        <TableRow
                                          key={eIdx}
                                          sx={{ "&:last-child td": { borderBottom: 0 } }}
                                        >
                                          <TableCell
                                            sx={{
                                              fontSize: "0.72rem",
                                              fontWeight: isRec ? 700 : 500,
                                              color: isRec ? "#0F172A" : "#64748B",
                                              width: "34%",
                                              py: 1,
                                            }}
                                          >
                                            {ev.label}
                                          </TableCell>
                                          <TableCell
                                            sx={{
                                              fontSize: "0.74rem",
                                              fontWeight: isRec ? 700 : 600,
                                              color: "#0F172A",
                                              py: 1,
                                            }}
                                          >
                                            {isRec && editingFlagId === flag.id ? (
                                              <Stack direction="row" spacing={0.5} alignItems="center">
                                                <TextField
                                                  size="small"
                                                  value={editedNetPay}
                                                  onChange={(e) => setEditedNetPay(e.target.value)}
                                                  sx={{
                                                    width: 120,
                                                    "& input": { py: 0.4, fontSize: "0.74rem" },
                                                  }}
                                                />
                                                <Button
                                                  size="small"
                                                  onClick={() => setEditingFlagId(null)}
                                                  sx={{ fontSize: "0.66rem", minWidth: 0, px: 0.75 }}
                                                >
                                                  Done
                                                </Button>
                                              </Stack>
                                            ) : (
                                              <Stack direction="row" spacing={0.6} alignItems="center">
                                                <span>
                                                  {isRec && editedNetPay ? editedNetPay : ev.value}
                                                </span>
                                                {isRec && isOpen && (
                                                  <IconButton
                                                    size="small"
                                                    aria-label="Edit recommended value note"
                                                    onClick={() => {
                                                      setEditingFlagId(flag.id);
                                                      setEditedNetPay(ev.value);
                                                    }}
                                                    sx={{ p: 0.25, color: "#94A3B8" }}
                                                  >
                                                    <EditOutlinedIcon sx={{ fontSize: 13 }} />
                                                  </IconButton>
                                                )}
                                              </Stack>
                                            )}
                                          </TableCell>
                                          <TableCell align="right" sx={{ py: 1 }}>
                                            <Chip
                                              size="small"
                                              label={isRec ? `✦ ${ev.tag}` : ev.tag}
                                              sx={{
                                                height: 19,
                                                fontSize: "0.64rem",
                                                fontWeight: 600,
                                                bgcolor: isMismatch
                                                  ? "#FEF3C7"
                                                  : isRec
                                                    ? "#FCE7F3"
                                                    : "#F1F5F9",
                                                color: isMismatch
                                                  ? "#B45309"
                                                  : isRec
                                                    ? "#BE185D"
                                                    : "#64748B",
                                              }}
                                            />
                                          </TableCell>
                                        </TableRow>
                                      );
                                    })}
                                  </TableBody>
                                </Table>
                              </Box>
                            )}

                            {/* Source chips */}
                            <Box sx={{ mb: 1.5 }}>
                              <Typography
                                sx={{
                                  fontSize: "0.6rem",
                                  fontWeight: 700,
                                  letterSpacing: "0.06em",
                                  color: "#64748B",
                                  mb: 0.6,
                                }}
                              >
                                SOURCE
                              </Typography>
                              <Stack direction="row" spacing={0.85} flexWrap="wrap">
                                {flag.source_refs.map((src) => (
                                  <Chip
                                    key={src}
                                    size="small"
                                    icon={<DescriptionOutlinedIcon sx={{ fontSize: "13px !important" }} />}
                                    deleteIcon={<ChevronRightIcon sx={{ fontSize: "14px !important" }} />}
                                    onDelete={() => setSourcePreview(src)}
                                    onClick={() => setSourcePreview(src)}
                                    label={src}
                                    variant="outlined"
                                    sx={{
                                      bgcolor: "#FFFFFF",
                                      borderColor: TRINET_BORDER,
                                      fontSize: "0.68rem",
                                      height: 25,
                                      cursor: "pointer",
                                      "&:hover": { borderColor: "#CBD5E1" },
                                    }}
                                  />
                                ))}
                              </Stack>
                            </Box>

                            <Divider sx={{ mb: 1.25, borderColor: isOpen ? "#FDE68A" : TRINET_BORDER }} />

                            <Stack
                              direction={{ xs: "column", sm: "row" }}
                              justifyContent="space-between"
                              alignItems={{ sm: "center" }}
                              gap={1.25}
                            >
                              {isOpen ? (
                                <>
                                  <Typography sx={{ fontSize: "0.68rem", color: "#64748B" }}>
                                    {flag.recommendation}
                                  </Typography>
                                  <Stack direction="row" spacing={1} flexShrink={0}>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      disabled={actionBusy}
                                      onClick={() => handleOpenFlagDialog(flag, "decline")}
                                      sx={{
                                        height: 29,
                                        fontSize: "0.72rem",
                                        px: 1.5,
                                        borderColor: "#FCA5A5",
                                        color: TRINET_CRIMSON,
                                        bgcolor: "#FFFFFF",
                                        "&:hover": { borderColor: TRINET_CRIMSON, bgcolor: "#FEF2F2" },
                                      }}
                                    >
                                      Decline
                                    </Button>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      startIcon={<CheckIcon sx={{ fontSize: "14px !important" }} />}
                                      disabled={actionBusy}
                                      onClick={() => handleOpenFlagDialog(flag, "accept")}
                                      sx={{
                                        height: 29,
                                        fontSize: "0.72rem",
                                        px: 1.5,
                                        bgcolor: TRINET_CRIMSON,
                                        "&:hover": { bgcolor: TRINET_CRIMSON_DARK },
                                      }}
                                    >
                                      {isNetPay ? "Confirm Net Pay" : "Accept & Confirm"}
                                    </Button>
                                  </Stack>
                                </>
                              ) : (
                                <>
                                  <Box>
                                    <Typography sx={{ fontSize: "0.7rem", fontWeight: 600, color: "#0F172A" }}>
                                      Decision by {flag.decided_by}
                                    </Typography>
                                    <Typography sx={{ fontSize: "0.68rem", color: "#64748B" }}>
                                      Rationale: {flag.analyst_rationale}
                                    </Typography>
                                  </Box>
                                  {so.status !== "Review Completed" && (
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      color="warning"
                                      disabled={actionBusy}
                                      onClick={() => handleOpenFlagDialog(flag, "reopen")}
                                      sx={{ height: 28, fontSize: "0.7rem" }}
                                    >
                                      Revert Decision
                                    </Button>
                                  )}
                                </>
                              )}
                            </Stack>
                          </Box>
                        );
                      })}
                    </Box>
                  </Collapse>
                </Box>
              );
            })}
          </Box>
        </CardContent>
      </Card>

      {/* Deterministic Payroll Breakdown + Distribution Info */}
      {calc && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", lg: "2fr 1fr" },
            gap: 1.75,
          }}
        >
          <Card elevation={0}>
            <CardContent sx={{ p: 2 }}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{ mb: 1.25 }}
              >
                <Typography sx={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A" }}>
                  Deterministic Final Pay Breakdown
                </Typography>
                <Chip
                  size="small"
                  label={calc.reconciled ? "Reconciled" : "Mismatch Detected"}
                  sx={{
                    height: 20,
                    fontSize: "0.66rem",
                    bgcolor: calc.reconciled ? "#DCFCE7" : "#FEF3C7",
                    color: calc.reconciled ? "#15803D" : "#B45309",
                  }}
                />
              </Stack>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Component</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell>Regular Earnings</TableCell>
                    <TableCell align="right">{currency(calc.regular_earnings)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>
                      PTO / Vacation Payout ({calc.pto_payout_hours} hrs
                      {calc.pto_mandated ? " · State Mandated" : ""})
                    </TableCell>
                    <TableCell align="right">{currency(calc.pto_payout_amount)}</TableCell>
                  </TableRow>
                  <TableRow sx={{ bgcolor: "#FAFBFD" }}>
                    <TableCell sx={{ fontWeight: 700 }}>Gross Pay</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      {currency(calc.gross_pay)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Pre-Tax Deductions</TableCell>
                    <TableCell align="right">−{currency(calc.pre_tax_deductions)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Federal Tax</TableCell>
                    <TableCell align="right">−{currency(calc.federal_tax)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>State Tax ({so.state})</TableCell>
                    <TableCell align="right">−{currency(calc.state_tax)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>FICA Tax (7.65%)</TableCell>
                    <TableCell align="right">−{currency(calc.fica_tax)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Post-Tax Deductions / Garnishments</TableCell>
                    <TableCell align="right">−{currency(calc.post_tax_deductions)}</TableCell>
                  </TableRow>
                  <TableRow sx={{ bgcolor: "#FAFBFD" }}>
                    <TableCell sx={{ fontWeight: 600 }}>HR Prod System Net Pay</TableCell>
                    <TableCell align="right">{currency(calc.system_net_pay)}</TableCell>
                  </TableRow>
                  <TableRow sx={{ bgcolor: "#F0FDF4" }}>
                    <TableCell sx={{ fontWeight: 700, color: "#15803D" }}>
                      Final Reconciled Net Pay
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: "#15803D" }}>
                      {currency(calc.calculated_net_pay)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card elevation={0}>
            <CardContent sx={{ p: 2 }}>
              <Typography sx={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", mb: 1.5 }}>
                Distribution Info
              </Typography>
              <Stack spacing={1.25}>
                <Box>
                  <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                    Payment Method
                  </Typography>
                  <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                    {calc.payment_method}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                    Check Date
                  </Typography>
                  <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                    {formatShortDate(calc.check_date)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                    Statutory Final Pay Deadline
                  </Typography>
                  <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                    {formatShortDate(calc.statutory_deadline)}
                  </Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                    COBRA Eligible
                  </Typography>
                  <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                    {calc.cobra_eligible ? "Yes (30-day notice)" : "No (Estate case)"}
                  </Typography>
                </Box>
                <Divider />
                <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>
                  Export History ({detail.exports.length})
                </Typography>
                {detail.exports.length === 0 ? (
                  <Typography sx={{ fontSize: "0.7rem", color: "#64748B" }}>
                    No packages exported yet.
                  </Typography>
                ) : (
                  detail.exports.slice(0, 4).map((ex) => (
                    <Typography key={ex.id} sx={{ fontSize: "0.7rem", color: "#334155" }}>
                      {ex.format.toUpperCase()} — {ex.file_name}
                    </Typography>
                  ))
                )}
              </Stack>
            </CardContent>
          </Card>
        </Box>
      )}

      {/* Correlated Agent Traces */}
      {detail.traces.length > 0 && (
        <Card elevation={0}>
          <CardContent sx={{ p: 2 }}>
            <Typography sx={{ fontSize: "0.86rem", fontWeight: 700, color: "#0F172A", mb: 1 }}>
              Correlated LLM &amp; Agent Traces
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Trace ID</TableCell>
                  <TableCell>Agent</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell align="right">Latency</TableCell>
                  <TableCell align="right">Tokens</TableCell>
                  <TableCell align="right">Cost (USD)</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {detail.traces.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell sx={{ fontFamily: "monospace", fontSize: "0.72rem" }}>
                      {t.trace_id}
                    </TableCell>
                    <TableCell>{t.agent_name}</TableCell>
                    <TableCell>{t.model_name}</TableCell>
                    <TableCell align="right">{t.latency_ms} ms</TableCell>
                    <TableCell align="right">{t.total_tokens}</TableCell>
                    <TableCell align="right">${t.cost_usd.toFixed(5)}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={t.status}
                        sx={{
                          height: 19,
                          fontSize: "0.66rem",
                          bgcolor: t.status === "flagged" ? "#FEF3C7" : "#DCFCE7",
                          color: t.status === "flagged" ? "#B45309" : "#15803D",
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Decline & Request Recalculation / Confirm / Revert Modal matching Screenshot 3 */}
      <Dialog
        open={Boolean(activeFlag)}
        onClose={() => setActiveFlag(null)}
        fullWidth
        maxWidth="xs"
        PaperProps={{
          sx: { borderRadius: 2.5, border: `1px solid ${TRINET_BORDER}` },
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.92rem",
            fontWeight: 700,
            pb: 1,
          }}
        >
          <span>
            {decisionType === "decline"
              ? "Decline & Request Recalculation"
              : decisionType === "reopen"
                ? "Revert Decision"
                : "Confirm & Rerun Pipeline"}
          </span>
          <IconButton size="small" onClick={() => setActiveFlag(null)}>
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2 }}>
          <Typography
            sx={{ fontSize: "0.74rem", fontWeight: 600, color: "#0F172A", mb: 0.75 }}
          >
            {decisionType === "decline"
              ? "Add a reason to decline"
              : decisionType === "reopen"
                ? "Add a reason to revert this decision"
                : "Add a confirmation rationale"}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            rows={3}
            size="small"
            placeholder={
              decisionType === "decline"
                ? "e.g. Request recalculation — the leave balance looks off for this pay period."
                : decisionType === "reopen"
                  ? "e.g. Reverting accidental decline to apply active garnishment order."
                  : "e.g. Verified leave balance in HR Passport; confirm updated net pay."
            }
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            error={Boolean(rationaleError)}
            helperText={rationaleError || ""}
            sx={{
              "& .MuiOutlinedInput-root": { fontSize: "0.76rem", borderRadius: 1.5 },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, pt: 0.5 }}>
          <Button
            size="small"
            variant="outlined"
            onClick={() => setActiveFlag(null)}
            disabled={actionBusy}
            sx={{
              fontSize: "0.74rem",
              borderColor: TRINET_BORDER,
              color: "#334155",
            }}
          >
            Cancel
          </Button>
          <Button
            size="small"
            variant="contained"
            disabled={actionBusy || rationale.trim().length < 5}
            onClick={() => void handleSubmitFlagDecision()}
            sx={{
              fontSize: "0.74rem",
              px: 1.75,
              bgcolor: TRINET_CRIMSON,
              "&:hover": { bgcolor: TRINET_CRIMSON_DARK },
              "&.Mui-disabled": { bgcolor: "#F3A3A3", color: "#FFFFFF" },
            }}
          >
            {decisionType === "decline"
              ? "Submit Decline"
              : decisionType === "reopen"
                ? "Revert Decision"
                : "Submit & Confirm"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Source Evidence Preview Modal */}
      <Dialog
        open={Boolean(sourcePreview)}
        onClose={() => setSourcePreview(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ fontSize: "0.92rem", fontWeight: 700 }}>
          Source Evidence — {sourcePreview}
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
            Read-only snapshot pulled from GraphQL Data Facade / MCP Server for {so.so_number}.
          </Typography>
          <Box
            component="pre"
            sx={{
              bgcolor: "#F8F9FB",
              border: `1px solid ${TRINET_BORDER}`,
              borderRadius: 1.5,
              p: 1.5,
              fontSize: "0.72rem",
              overflowX: "auto",
              maxHeight: 320,
              m: 0,
            }}
          >
            {JSON.stringify(detail.external_context || detail.payroll_calculation || {}, null, 2)}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button size="small" onClick={() => setSourcePreview(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4500}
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
