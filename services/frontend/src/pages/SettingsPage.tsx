import CloseIcon from "@mui/icons-material/Close";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { fetchPlatformSettings, updateConsolePreferences } from "../api/trinetApi";
import { TRINET_BORDER } from "../theme/theme";
import type {
  ConsolePreferences,
  IntegrationCardItem,
  PlatformSettings,
} from "../types/trinet";

const DEFAULT_PREFS: ConsolePreferences = {
  email_on_confirmation_pause: true,
  daily_digest_completed: true,
  exception_alerts: true,
  require_analyst_confirmation: true,
  auto_complete_action_25_audits: true,
};

const STORAGE_KEY = "trinet:settings-preferences";

function GreenSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
}) {
  return (
    <Switch
      checked={checked}
      onChange={onChange}
      inputProps={{ "aria-label": ariaLabel }}
      sx={{
        width: 38,
        height: 22,
        padding: 0,
        "& .MuiSwitch-switchBase": {
          padding: 0,
          margin: "2px",
          transitionDuration: "200ms",
          "&.Mui-checked": {
            transform: "translateX(16px)",
            color: "#FFFFFF",
            "& + .MuiSwitch-track": {
              backgroundColor: "#10B981",
              opacity: 1,
              border: 0,
            },
          },
        },
        "& .MuiSwitch-thumb": {
          boxSizing: "border-box",
          width: 18,
          height: 18,
          boxShadow: "0 1px 2px rgba(15,23,42,0.18)",
        },
        "& .MuiSwitch-track": {
          borderRadius: 22 / 2,
          backgroundColor: "#CBD5E1",
          opacity: 1,
        },
      }}
    />
  );
}

function PreferenceRow({
  title,
  subtitle,
  checked,
  onToggle,
  last = false,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  onToggle: () => void;
  last?: boolean;
}) {
  return (
    <Stack
      direction="row"
      justifyContent="space-between"
      alignItems="center"
      spacing={2}
      sx={{
        px: 2.25,
        py: 1.5,
        borderBottom: last ? "none" : "1px solid #F1F5F9",
      }}
    >
      <Box>
        <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "#0F172A" }}>
          {title}
        </Typography>
        <Typography sx={{ fontSize: "0.68rem", color: "#94A3B8", mt: 0.2 }}>
          {subtitle}
        </Typography>
      </Box>
      <GreenSwitch checked={checked} onChange={onToggle} ariaLabel={title} />
    </Stack>
  );
}

export function SettingsPage() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [prefs, setPrefs] = useState<ConsolePreferences>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PREFS;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void fetchPlatformSettings()
      .then((data) => {
        setSettings(data);
        if (data.preferences) {
          setPrefs(data.preferences);
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data.preferences));
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings."))
      .finally(() => setLoading(false));
  }, []);

  const handleToggle = (key: keyof ConsolePreferences) => {
    const next: ConsolePreferences = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    void updateConsolePreferences(next)
      .then(() => {
        setToast("Preference saved.");
      })
      .catch(() => {
        setToast("Saved locally (server offline).");
      });
  };

  if (loading) {
    return (
      <Stack direction="row" spacing={2} justifyContent="center" sx={{ py: 10 }}>
        <CircularProgress size={22} />
      </Stack>
    );
  }
  if (error || !settings) {
    return <Alert severity="error">{error || "Unable to load settings."}</Alert>;
  }

  const account = settings.account || {
    name: "Alicia Gomez",
    role: "Payroll Analyst",
    email: "agomez@trinet.com",
  };

  const integrations: IntegrationCardItem[] = settings.integrations || [
    {
      id: "salesforce",
      code: "SF",
      name: "Salesforce",
      color: "#2563EB",
      description: "Service order lifecycle, case queues, Action 10/20/25/30 status tracking.",
      status: "Connected",
      sync_label: "Sync: Live",
      metric_label: "9 service orders synced today",
    },
    {
      id: "hrprod",
      code: "HP",
      name: "HRPROD",
      color: "#312E81",
      description: "Employee job data, termination details, payroll cycle, and benefits eligibility.",
      status: "Connected",
      sync_label: "Sync: Live",
      metric_label: "142 field reads today",
    },
    {
      id: "hr_passport",
      code: "HX",
      name: "HR Passport",
      color: "#EA580C",
      description: "Leave and vacation balance cross-validation for leave payout calculations.",
      status: "Connected",
      sync_label: "Sync: Live",
      metric_label: "6 balance checks today",
    },
    {
      id: "distribution",
      code: "DS",
      name: "Distribution System",
      color: "#059669",
      description: "Payment type and distribution center lookup — read-only, no amounts processed.",
      status: "Connected",
      sync_label: "Sync: Live",
      metric_label: "3 payment lookups today",
    },
    {
      id: "legal_rules",
      code: "LC",
      name: "Legal Compliance Rules",
      color: "#334155",
      description: "State + termination-type pay rule and due-date lookups.",
      status: "Needs Attention",
      sync_label: "Sync: Degraded",
      metric_label: "Owner unconfirmed — manual spreadsheet",
    },
  ];

  return (
    <Stack spacing={2}>
      {/* Page Header */}
      <Box>
        <Typography variant="h4">Settings</Typography>
        <Typography sx={{ fontSize: "13.5px", color: "#64748B", mt: 0.5 }}>
          Console preferences, automation thresholds, and connected systems.
        </Typography>
      </Box>

      {/* Account Card */}
      <Card elevation={0}>
        <Box sx={{ px: 2.25, py: 1.25, borderBottom: "1px solid #F1F5F9" }}>
          <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
            Account
          </Typography>
        </Box>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={{ xs: 1.5, sm: 4 }}
          sx={{ px: 2.25, py: 1.75 }}
        >
          <Box>
            <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8", mb: 0.25 }}>Name</Typography>
            <Typography sx={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A" }}>
              {account.name}
            </Typography>
          </Box>
          <Box>
            <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8", mb: 0.25 }}>Role</Typography>
            <Typography sx={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A" }}>
              {account.role}
            </Typography>
          </Box>
          <Box>
            <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8", mb: 0.25 }}>Email</Typography>
            <Typography sx={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A" }}>
              {account.email}
            </Typography>
          </Box>
        </Stack>
      </Card>

      {/* Notification Preferences Card */}
      <Card elevation={0}>
        <Box sx={{ px: 2.25, py: 1.25, borderBottom: "1px solid #F1F5F9" }}>
          <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
            Notification Preferences
          </Typography>
        </Box>
        <Box>
          <PreferenceRow
            title="Email me when a case is paused for my confirmation"
            subtitle="Sent immediately when the agent flags a case"
            checked={prefs.email_on_confirmation_pause}
            onToggle={() => handleToggle("email_on_confirmation_pause")}
          />
          <PreferenceRow
            title="Daily digest of completed cases"
            subtitle="Summary email at 6:00 PM local time"
            checked={prefs.daily_digest_completed}
            onToggle={() => handleToggle("daily_digest_completed")}
          />
          <PreferenceRow
            title="Exception alerts"
            subtitle="Notify when a case is routed to a specialist team"
            checked={prefs.exception_alerts}
            onToggle={() => handleToggle("exception_alerts")}
            last
          />
        </Box>
      </Card>

      {/* Automation Thresholds Card */}
      <Card elevation={0}>
        <Box sx={{ px: 2.25, py: 1.25, borderBottom: "1px solid #F1F5F9" }}>
          <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
            Automation Thresholds
          </Typography>
        </Box>
        <Box>
          <PreferenceRow
            title="Require analyst confirmation on every submission"
            subtitle="Recommended while automation is being validated"
            checked={prefs.require_analyst_confirmation}
            onToggle={() => handleToggle("require_analyst_confirmation")}
          />
          <PreferenceRow
            title="Let AI complete Action 25 audits automatically"
            subtitle="Falls back to a human auditor only when AI confidence is low"
            checked={prefs.auto_complete_action_25_audits}
            onToggle={() => handleToggle("auto_complete_action_25_audits")}
            last
          />
        </Box>
      </Card>

      {/* Integrations Card */}
      <Card elevation={0}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ px: 2.25, py: 1.25, borderBottom: "1px solid #F1F5F9" }}
        >
          <Typography sx={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A" }}>
            Integrations
          </Typography>
          <Typography sx={{ fontSize: "0.68rem", color: "#94A3B8" }}>
            Systems the agent pipeline reads from and writes to
          </Typography>
        </Stack>
        <Box
          sx={{
            p: 2,
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
            gap: 1.75,
          }}
        >
          {integrations.map((item) => {
            const isConnected = item.status === "Connected";
            const isLegal = item.id === "legal_rules";
            return (
              <Box
                key={item.id}
                onClick={isLegal ? () => setRulesModalOpen(true) : undefined}
                sx={{
                  border: `1px solid ${TRINET_BORDER}`,
                  borderRadius: 2,
                  p: 2,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  minHeight: 112,
                  bgcolor: "#FFFFFF",
                  cursor: isLegal ? "pointer" : "default",
                  transition: "border-color 0.15s ease",
                  "&:hover": isLegal ? { borderColor: "#CBD5E1" } : undefined,
                }}
              >
                <Box>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.85}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box
                        sx={{
                          width: 24,
                          height: 24,
                          borderRadius: 1,
                          bgcolor: item.color,
                          color: "#FFFFFF",
                          fontSize: "0.62rem",
                          fontWeight: 700,
                          display: "grid",
                          placeItems: "center",
                          flexShrink: 0,
                        }}
                      >
                        {item.code}
                      </Box>
                      <Typography sx={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A" }}>
                        {item.name}
                      </Typography>
                    </Stack>
                    <Chip
                      size="small"
                      label={
                        <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.55 }}>
                          <Box
                            sx={{
                              width: 5,
                              height: 5,
                              borderRadius: "50%",
                              bgcolor: isConnected ? "#16A34A" : "#CA8A04",
                            }}
                          />
                          {item.status}
                        </Box>
                      }
                      sx={{
                        height: 20,
                        fontSize: "0.64rem",
                        fontWeight: 600,
                        borderRadius: "999px",
                        bgcolor: isConnected ? "#ECFDF5" : "#FEF9C3",
                        color: isConnected ? "#15803D" : "#A16207",
                        "& .MuiChip-label": { px: 0.9 },
                      }}
                    />
                  </Stack>
                  <Typography sx={{ fontSize: "0.7rem", color: "#64748B", lineHeight: 1.45 }}>
                    {item.description}
                  </Typography>
                </Box>

                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ pt: 1.5 }}
                >
                  <Typography sx={{ fontSize: "0.65rem", color: "#94A3B8" }}>
                    {item.metric_label}
                  </Typography>
                  <Typography sx={{ fontSize: "0.65rem", color: "#94A3B8", fontWeight: 500 }}>
                    {item.sync_label}
                  </Typography>
                </Stack>
              </Box>
            );
          })}
        </Box>
      </Card>

      {/* Deterministic State Statutory Rules Modal (click Legal Compliance Rules card) */}
      <Dialog
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        fullWidth
        maxWidth="md"
        PaperProps={{ sx: { borderRadius: 2.5, border: `1px solid ${TRINET_BORDER}` } }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.95rem",
            fontWeight: 700,
          }}
        >
          Deterministic State Statutory Rules
          <IconButton size="small" onClick={() => setRulesModalOpen(false)}>
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ p: 0 }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>State</TableCell>
                  <TableCell>Involuntary Deadline</TableCell>
                  <TableCell>Voluntary (days)</TableCell>
                  <TableCell>PTO Payout Mandated</TableCell>
                  <TableCell>Citation</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {settings.state_rules.map((r) => (
                  <TableRow key={r.state} hover>
                    <TableCell sx={{ fontWeight: 600 }}>
                      {r.state} — {r.state_name}
                    </TableCell>
                    <TableCell>{r.involuntary_rule}</TableCell>
                    <TableCell>{r.voluntary_deadline_days} days</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={r.pto_payout_mandated ? "Mandated" : "Policy"}
                        sx={{
                          height: 20,
                          fontSize: "0.66rem",
                          bgcolor: r.pto_payout_mandated ? "#FEF3C7" : "#F1F5F9",
                          color: r.pto_payout_mandated ? "#B45309" : "#475569",
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ fontFamily: "monospace", fontSize: "0.72rem" }}>
                      {r.citation}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button size="small" variant="contained" onClick={() => setRulesModalOpen(false)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={2500}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity="success" onClose={() => setToast(null)} sx={{ py: 0.25 }}>
          {toast}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
