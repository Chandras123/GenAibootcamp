import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Chip, Stack, Tooltip, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import type { ServiceOrder } from "../../types/trinet";
import { TRINET_BORDER } from "../../theme/theme";
import { PriorityDot } from "../common/StatusChip";

const COLUMNS: Array<{ status: string; label: string; hint: string }> = [
  {
    status: "Pending",
    label: "PENDING",
    hint: "Not yet picked up by the AI — sitting in the queue waiting to be processed.",
  },
  {
    status: "Action Required",
    label: "ACTION REQUIRED",
    hint: "The pipeline is blocked — needs your confirmation, or was flagged as an exception and routed elsewhere for resolution.",
  },
  {
    status: "Approval Pending",
    label: "APPROVAL PENDING",
    hint: "AI has finished processing this case — nothing is blocked. It just needs you to click Mark as Reviewed.",
  },
  {
    status: "Review Completed",
    label: "REVIEW COMPLETED",
    hint: "You've clicked Mark as Reviewed — the case is fully closed out.",
  },
];

export function KanbanBoard({
  orders,
}: {
  orders: ServiceOrder[];
  onProcess?: (soNumber: string) => void;
  processingSo?: string | null;
}) {
  const navigate = useNavigate();

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, 1fr)",
          lg: "repeat(4, 1fr)",
        },
        bgcolor: "#FAFBFD",
        alignItems: "stretch",
      }}
    >
      {COLUMNS.map((col, idx) => {
        const colItems = orders.filter((o) =>
          col.status === "Pending"
            ? o.status === "Pending" || o.status === "In Progress"
            : o.status === col.status,
        );
        const isLast = idx === COLUMNS.length - 1;
        return (
          <Box
            key={col.status}
            sx={{
              display: "flex",
              flexDirection: "column",
              borderRight: {
                xs: "none",
                lg: isLast ? "none" : `1px solid ${TRINET_BORDER}`,
              },
              borderBottom: {
                xs: isLast ? "none" : `1px solid ${TRINET_BORDER}`,
                lg: "none",
              },
              minWidth: 0,
              maxHeight: 540,
            }}
          >
            {/* Column header matching reference screenshot */}
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{
                px: 1.75,
                py: 1.25,
                bgcolor: "#FFFFFF",
                borderBottom: `1px solid ${TRINET_BORDER}`,
              }}
            >
              <Stack direction="row" spacing={0.65} alignItems="center" sx={{ minWidth: 0 }}>
                <Typography
                  sx={{
                    fontSize: "12px",
                    fontWeight: 600,
                    letterSpacing: "0.03em",
                    color: "#334155",
                    textTransform: "uppercase",
                  }}
                  noWrap
                >
                  {col.label}
                </Typography>
                <Tooltip
                  title={col.hint}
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
                        maxWidth: 240,
                        boxShadow: "0 8px 20px rgba(15, 23, 42, 0.22)",
                      },
                    },
                  }}
                >
                  <InfoOutlinedIcon
                    sx={{
                      fontSize: 14,
                      color: "#94A3B8",
                      cursor: "help",
                      flexShrink: 0,
                      "&:hover": { color: "#475569" },
                    }}
                  />
                </Tooltip>
              </Stack>

              <Chip
                size="small"
                label={colItems.length}
                sx={{
                  height: 20,
                  minWidth: 24,
                  fontSize: "11px",
                  fontWeight: 600,
                  bgcolor: "#F1F5F9",
                  color: "#64748B",
                  borderRadius: "20px",
                  "& .MuiChip-label": { px: 1 },
                }}
              />
            </Stack>

            {/* Scrollable column body */}
            <Box
              sx={{
                flex: 1,
                overflowY: "auto",
                p: 1.5,
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                minHeight: 180,
              }}
            >
              {colItems.length === 0 && (
                <Typography
                  sx={{
                    fontSize: "12px",
                    color: "#94A3B8",
                    textAlign: "center",
                    py: 3,
                    fontStyle: "italic",
                  }}
                >
                  No orders
                </Typography>
              )}
              {colItems.map((order) => (
                <Box
                  key={order.id}
                  onClick={() => navigate(`/service-orders/${order.so_number}`)}
                  sx={{
                    bgcolor: "#FFFFFF",
                    border: `1px solid ${TRINET_BORDER}`,
                    borderLeft: "3px solid #CBD5E1",
                    borderRadius: "8px",
                    px: "14px",
                    py: "12px",
                    cursor: "pointer",
                    transition: "box-shadow 0.12s ease, border-color 0.12s ease",
                    "&:hover": {
                      boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                      borderColor: "#CBD5E1",
                    },
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="flex-start"
                    gap={1}
                  >
                    <Typography
                      sx={{
                        fontSize: "12.5px",
                        fontWeight: 400,
                        color: "#334155",
                        lineHeight: 1.3,
                      }}
                      noWrap
                    >
                      {order.employee_name}
                    </Typography>
                    <PriorityDot priority={order.priority} />
                  </Stack>

                  <Typography
                    sx={{
                      fontSize: "14px",
                      fontWeight: 600,
                      color: "#0F172A",
                      lineHeight: 1.3,
                      mt: "7px",
                    }}
                  >
                    {order.so_number}
                  </Typography>

                  <Typography
                    sx={{
                      fontSize: "11.5px",
                      color: "#64748B",
                      lineHeight: 1.3,
                      mt: "7px",
                    }}
                    noWrap
                  >
                    {order.client_entity} &middot; {order.state} &middot;{" "}
                    {order.ai_confidence > 0 ? `${order.ai_confidence}%` : "—"}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
