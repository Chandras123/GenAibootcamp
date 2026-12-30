import { Avatar, Box, Chip } from "@mui/material";

const STATUS_STYLES: Record<string, { bg: string; fg: string; dot: string }> = {
  "Action Required": { bg: "#FFF1EC", fg: "#C2410C", dot: "#EA580C" },
  "Approval Pending": { bg: "#FEF9C3", fg: "#A16207", dot: "#CA8A04" },
  "Review Completed": { bg: "#DCFCE7", fg: "#15803D", dot: "#16A34A" },
  "In Progress": { bg: "#EFF6FF", fg: "#1D4ED8", dot: "#2563EB" },
  Pending: { bg: "#F1F5F9", fg: "#475569", dot: "#64748B" },
  Failed: { bg: "#FEE2E2", fg: "#B91C1C", dot: "#DC2626" },
};

const PRIORITY_STYLES: Record<string, { bg: string; fg: string; dot: string }> = {
  High: { bg: "#FFF1EC", fg: "#C2410C", dot: "#EA580C" },
  Medium: { bg: "#FEF9C3", fg: "#A16207", dot: "#CA8A04" },
  Low: { bg: "#F1F5F9", fg: "#475569", dot: "#64748B" },
};

export function StatusPill({ status }: { status: string }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.Pending;
  return (
    <Chip
      size="small"
      label={
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.65 }}>
          <Box
            sx={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              bgcolor: style.dot,
              flexShrink: 0,
            }}
          />
          {status}
        </Box>
      }
      sx={{
        bgcolor: style.bg,
        color: style.fg,
        fontWeight: 600,
        fontSize: "11px",
        height: 23,
        borderRadius: "999px",
        "& .MuiChip-label": { px: 1.2 },
      }}
    />
  );
}

export function PriorityDot({ priority }: { priority: string }) {
  const style = PRIORITY_STYLES[priority] || PRIORITY_STYLES.Low;
  return (
    <Chip
      size="small"
      label={
        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.6 }}>
          <Box
            sx={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              bgcolor: style.dot,
              flexShrink: 0,
            }}
          />
          {priority}
        </Box>
      }
      sx={{
        bgcolor: style.bg,
        color: style.fg,
        fontWeight: 600,
        fontSize: "11px",
        height: 23,
        borderRadius: "999px",
        "& .MuiChip-label": { px: 1.1 },
      }}
    />
  );
}

export function ConfidenceBadge({ value }: { value: number }) {
  if (value === 0) {
    return (
      <Chip
        size="small"
        label="—"
        sx={{
          bgcolor: "#F1F5F9",
          color: "#64748B",
          fontWeight: 600,
          height: 21,
          fontSize: "0.7rem",
          borderRadius: 1,
        }}
      />
    );
  }
  const style =
    value >= 80
      ? { bg: "#DCFCE7", fg: "#15803D" }
      : value >= 55
        ? { bg: "#FEF9C3", fg: "#A16207" }
        : { bg: "#FFF1EC", fg: "#C2410C" };
  return (
    <Chip
      size="small"
      label={`${value}%`}
      sx={{
        bgcolor: style.bg,
        color: style.fg,
        fontWeight: 600,
        height: 22,
        fontSize: "11px",
        borderRadius: "999px",
        "& .MuiChip-label": { px: 1 },
      }}
    />
  );
}

export interface AgentMeta {
  initials: string;
  bg: string;
  fg: string;
  shortLabel: string;
}

export function getAgentMeta(actorName: string): AgentMeta {
  const name = actorName.toLowerCase();
  if (name.includes("supervisor") || name.includes("orchestrator")) {
    return { initials: "OA", bg: "#EDE9FE", fg: "#7C3AED", shortLabel: "Orchestrator" };
  }
  if (name.includes("planner")) {
    return { initials: "PL", bg: "#E0F2FE", fg: "#0284C7", shortLabel: "Planner" };
  }
  if (name.includes("validation") && !name.includes("output")) {
    return { initials: "VA", bg: "#CCFBF1", fg: "#0D9488", shortLabel: "Validation" };
  }
  if (name.includes("compliance")) {
    return { initials: "CA", bg: "#FFEDD5", fg: "#C2410C", shortLabel: "Compliance" };
  }
  if (name.includes("payroll")) {
    return { initials: "PC", bg: "#FCE7F3", fg: "#BE185D", shortLabel: "Payroll calculation" };
  }
  if (name.includes("execution")) {
    return { initials: "EA", bg: "#DCFCE7", fg: "#15803D", shortLabel: "Execution" };
  }
  if (name.includes("output")) {
    return { initials: "OV", bg: "#E0E7FF", fg: "#4338CA", shortLabel: "Audit & Review" };
  }
  if (name.includes("alicia")) {
    return { initials: "AG", bg: "#1E293B", fg: "#FFFFFF", shortLabel: "Analyst" };
  }
  return { initials: "SY", bg: "#F1F5F9", fg: "#475569", shortLabel: "System" };
}

export function AgentAvatar({
  name,
  size = 28,
}: {
  name: string;
  size?: number;
}) {
  const meta = getAgentMeta(name);
  return (
    <Avatar
      sx={{
        width: size,
        height: size,
        bgcolor: meta.bg,
        color: meta.fg,
        fontSize: size >= 40 ? "0.85rem" : "0.66rem",
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {meta.initials}
    </Avatar>
  );
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return "—";
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelativeTime(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function getActivityBadge(eventType: string): {
  label: string;
  bg: string;
  fg: string;
} | null {
  switch (eventType) {
    case "exception_detected":
    case "exception_reopened":
      return { label: "Needs review", bg: "#FFF1EC", fg: "#C2410C" };
    case "stage_failed":
      return { label: "Flagged", bg: "#FEE2E2", fg: "#B91C1C" };
    case "awaiting_final_approval":
      return { label: "Ready", bg: "#FEF9C3", fg: "#A16207" };
    case "final_approval_completed":
      return { label: "Approved", bg: "#DCFCE7", fg: "#15803D" };
    default:
      return null;
  }
}
