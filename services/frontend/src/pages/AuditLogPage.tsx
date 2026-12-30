import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Divider,
  Menu,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { fetchAuditLog } from "../api/trinetApi";
import { AgentAvatar } from "../components/common/StatusChip";
import { TRINET_BLUE, TRINET_BORDER } from "../theme/theme";
import type { AuditLogResponse } from "../types/trinet";

type RangeKey = "today" | "week" | "month";

const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
};

export function AuditLogPage() {
  const [data, setData] = useState<AuditLogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actorType, setActorType] = useState("all");
  const [range, setRange] = useState<RangeKey>("today");
  const [rangeAnchor, setRangeAnchor] = useState<null | HTMLElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAuditLog({
        actor_type: actorType !== "all" ? actorType : undefined,
        page,
        page_size: pageSize,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit log.");
    } finally {
      setLoading(false);
    }
  }, [actorType, page, pageSize]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  return (
    <Stack spacing={2.5}>
      {/* Page Head matching reference */}
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1.5}
      >
        <Box>
          <Typography variant="h4">Audit Log</Typography>
          <Typography sx={{ fontSize: "13.5px", color: "#64748B", mt: 0.5 }}>
            Full system history — every agent action, human confirmation, and system event, in order.
          </Typography>
        </Box>

        <Box
          onClick={(e) => setRangeAnchor(e.currentTarget)}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            height: 32,
            px: 1.5,
            borderRadius: "7px",
            border: `1px solid ${TRINET_BORDER}`,
            bgcolor: "#FFFFFF",
            cursor: "pointer",
            fontSize: "12.5px",
            fontWeight: 500,
            color: "#0F172A",
          }}
        >
          <CalendarTodayOutlinedIcon sx={{ fontSize: 14, color: "#64748B" }} />
          <span>{RANGE_LABELS[range]}</span>
          <KeyboardArrowDownIcon sx={{ fontSize: 15, color: "#64748B" }} />
        </Box>
        <Menu
          anchorEl={rangeAnchor}
          open={Boolean(rangeAnchor)}
          onClose={() => setRangeAnchor(null)}
          PaperProps={{ sx: { minWidth: 135, border: `1px solid ${TRINET_BORDER}` } }}
        >
          {(["today", "week", "month"] as const).map((key) => (
            <MenuItem
              key={key}
              selected={range === key}
              onClick={() => {
                setRange(key);
                setRangeAnchor(null);
              }}
              sx={{ fontSize: "12.5px", py: 0.75 }}
            >
              {RANGE_LABELS[key]}
            </MenuItem>
          ))}
        </Menu>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {/* Recent Events Panel matching reference */}
      <Card elevation={0}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ px: 2.25, py: 1.5 }}
        >
          <Typography sx={{ fontSize: "13.5px", fontWeight: 600, color: "#0F172A" }}>
            Recent Events
          </Typography>

          <Select
            size="small"
            value={actorType}
            onChange={(e) => {
              setActorType(e.target.value);
              setPage(1);
            }}
            sx={{
              height: 30,
              fontSize: "12.5px",
              minWidth: 145,
              borderRadius: "7px",
              bgcolor: "#FFFFFF",
              "& fieldset": { borderColor: TRINET_BORDER },
            }}
          >
            <MenuItem value="all" sx={{ fontSize: "12.5px" }}>
              All
            </MenuItem>
            <MenuItem value="agent" sx={{ fontSize: "12.5px" }}>
              Agent Actions
            </MenuItem>
            <MenuItem value="human" sx={{ fontSize: "12.5px" }}>
              Human Actions
            </MenuItem>
            <MenuItem value="system" sx={{ fontSize: "12.5px" }}>
              System Events
            </MenuItem>
          </Select>
        </Stack>

        <Divider />

        {loading ? (
          <Stack direction="row" spacing={2} justifyContent="center" sx={{ py: 6 }}>
            <CircularProgress size={20} />
            <Typography sx={{ fontSize: "13px", color: "#64748B" }}>
              Loading audit trail...
            </Typography>
          </Stack>
        ) : (
          <>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Timestamp</TableCell>
                    <TableCell>Service Order</TableCell>
                    <TableCell>Actor</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>System</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(data?.items || []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} align="center" sx={{ py: 5, color: "#64748B" }}>
                        No audit events found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (data?.items || []).map((ev) => (
                      <TableRow key={ev.id} hover>
                        <TableCell sx={{ whiteSpace: "nowrap", color: "#64748B", fontSize: "12.5px" }}>
                          {new Date(ev.created_at).toLocaleString("en-US", {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </TableCell>
                        <TableCell>
                          {ev.so_number ? (
                            <RouterLink
                              to={`/service-orders/${ev.so_number}`}
                              style={{
                                color: TRINET_BLUE,
                                textDecoration: "none",
                                fontWeight: 600,
                                fontSize: "13px",
                              }}
                            >
                              {ev.so_number}
                            </RouterLink>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <AgentAvatar name={ev.actor_name} size={24} />
                            <Typography sx={{ fontSize: "13px", fontWeight: 500, color: "#0F172A" }}>
                              {ev.actor_name}
                            </Typography>
                          </Stack>
                        </TableCell>
                        <TableCell sx={{ fontSize: "13px", color: "#334155" }}>
                          {ev.summary}
                        </TableCell>
                        <TableCell sx={{ fontSize: "12.5px", color: "#64748B", whiteSpace: "nowrap" }}>
                          {ev.source_system}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Pagination matching reference */}
            <Box
              sx={{
                px: 2.25,
                py: 1.25,
                display: "flex",
                flexWrap: "wrap",
                gap: 2,
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid #F1F5F9",
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography sx={{ fontSize: "12px", color: "#64748B" }}>
                  Rows per page
                </Typography>
                <Select
                  size="small"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  sx={{ fontSize: "12px", height: 26, borderRadius: 1 }}
                >
                  {[10, 20, 50].map((sz) => (
                    <MenuItem key={sz} value={sz} sx={{ fontSize: "12px" }}>
                      {sz}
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
                    height: 28,
                    fontSize: "12px",
                    px: 1.25,
                    borderColor: TRINET_BORDER,
                    color: "#334155",
                  }}
                >
                  Prev
                </Button>
                <Typography sx={{ fontSize: "12.5px", color: "#334155", fontWeight: 500 }}>
                  Page {page} of {data?.total_pages || 1}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={page >= (data?.total_pages || 1)}
                  endIcon={<ChevronRightIcon sx={{ fontSize: "14px !important" }} />}
                  onClick={() => setPage((p) => p + 1)}
                  sx={{
                    height: 28,
                    fontSize: "12px",
                    px: 1.25,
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
    </Stack>
  );
}
