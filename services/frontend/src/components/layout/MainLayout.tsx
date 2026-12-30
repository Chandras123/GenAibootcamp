import AssignmentTurnedInOutlinedIcon from "@mui/icons-material/AssignmentTurnedInOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import GridViewOutlinedIcon from "@mui/icons-material/GridViewOutlined";
import HealthAndSafetyOutlinedIcon from "@mui/icons-material/HealthAndSafetyOutlined";
import HistoryOutlinedIcon from "@mui/icons-material/HistoryOutlined";
import HourglassEmptyOutlinedIcon from "@mui/icons-material/HourglassEmptyOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import MonitorHeartOutlinedIcon from "@mui/icons-material/MonitorHeartOutlined";
import NotificationsNoneOutlinedIcon from "@mui/icons-material/NotificationsNoneOutlined";
import SearchIcon from "@mui/icons-material/Search";
import SendIcon from "@mui/icons-material/Send";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import SmartToyOutlinedIcon from "@mui/icons-material/SmartToyOutlined";
import SubdirectoryArrowRightIcon from "@mui/icons-material/SubdirectoryArrowRight";
import {
  Alert,
  AppBar,
  Autocomplete,
  Avatar,
  Badge,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Popover,
  Snackbar,
  Stack,
  Switch,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { type FormEvent, useEffect, useState } from "react";
import { Link as RouterLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { askAssistant, fetchDashboardSummary, fetchServiceOrders } from "../../api/trinetApi";
import { formatRelativeTime, StatusPill } from "../common/StatusChip";
import { TRINET_BORDER, TRINET_CRIMSON, TRINET_ORANGE } from "../../theme/theme";
import type { ServiceOrder } from "../../types/trinet";

const DRAWER_WIDTH = 236;
const DRAWER_COLLAPSED = 52;

const PRIMARY_NAV = [
  { label: "Termination Dashboard", to: "/", icon: <GridViewOutlinedIcon sx={{ fontSize: 16 }} /> },
  { label: "Agent Activity", to: "/agent-activity", icon: <SmartToyOutlinedIcon sx={{ fontSize: 16 }} /> },
  { label: "Analytics", to: "/analytics", icon: <ShowChartIcon sx={{ fontSize: 16 }} /> },
  { label: "Audit Log", to: "/audit-log", icon: <HistoryOutlinedIcon sx={{ fontSize: 16 }} /> },
];

const UPCOMING_SECTIONS = [
  { key: "leave", label: "LEAVE MANAGEMENT", icon: <CalendarTodayOutlinedIcon sx={{ fontSize: 14 }} /> },
  { key: "benefits", label: "BENEFITS", icon: <HealthAndSafetyOutlinedIcon sx={{ fontSize: 15 }} /> },
  { key: "onboarding", label: "ONBOARDING", icon: <BadgeOutlinedIcon sx={{ fontSize: 15 }} /> },
];

function TriNetLogo({ collapsed }: { collapsed: boolean }) {
  return (
    <Stack
      direction="row"
      spacing={0.9}
      alignItems="center"
      component={RouterLink}
      to="/"
      sx={{ textDecoration: "none", color: "#0F172A" }}
    >
      <Box sx={{ display: "grid", gridTemplateColumns: "6px 6px", gap: "2.5px" }}>
        <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: TRINET_ORANGE }} />
        <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "#F59E0B" }} />
        <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "#2B3D73" }} />
        <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "transparent" }} />
      </Box>
      {!collapsed && (
        <Typography
          sx={{
            fontSize: "19px",
            fontWeight: 600,
            letterSpacing: "-0.01em",
            lineHeight: 1,
          }}
        >
          trinet
        </Typography>
      )}
    </Stack>
  );
}

export function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [wseOpen, setWseOpen] = useState(true);
  const [upcomingOpen, setUpcomingOpen] = useState<Record<string, boolean>>({
    leave: true,
    benefits: false,
    onboarding: false,
  });

  const [globalSearch, setGlobalSearch] = useState("");
  const [searchOptions, setSearchOptions] = useState<ServiceOrder[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [profileAnchor, setProfileAnchor] = useState<null | HTMLElement>(null);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [notifDialogOpen, setNotifDialogOpen] = useState(false);
  const [logoutToast, setLogoutToast] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState<{
    actionRequired: boolean;
    approvalPending: boolean;
    escalations: boolean;
    reviewCompleted: boolean;
  }>(() => {
    try {
      const saved = window.localStorage.getItem("trinet:notif-prefs");
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return {
      actionRequired: true,
      approvalPending: true,
      escalations: true,
      reviewCompleted: false,
    };
  });
  const [notifAnchor, setNotifAnchor] = useState<null | HTMLElement>(null);
  const [notifications, setNotifications] = useState<
    Array<{
      id: string;
      dotColor: string;
      title: string;
      time: string;
      to: string;
    }>
  >([]);
  const [alertCount, setAlertCount] = useState(0);

  const toggleNotifPref = (key: keyof typeof notifPrefs) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem("trinet:notif-prefs", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Ask AI slide-over panel (matching reference aiPanel)
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [askLoading, setAskLoading] = useState(false);
  const [askContext, setAskContext] = useState<string | null>(null);
  const [askMessages, setAskMessages] = useState<
    Array<{
      id: string;
      role: "user" | "assistant";
      text: string;
      related?: string[];
      isError?: boolean;
    }>
  >([
    {
      id: "welcome",
      role: "assistant",
      text: "Here's your termination pipeline for today. Ask me about open cases, exceptions, or anything on this dashboard.",
    },
  ]);
  const ASK_AI_CHIPS = [
    "What needs my attention?",
    "How many cases today?",
    "Any action required?",
  ];

  useEffect(() => {
    const match = location.pathname.match(/^\/service-orders\/([^/]+)/);
    if (match) {
      setAskContext(decodeURIComponent(match[1]));
    } else {
      setAskContext(null);
    }
  }, [location.pathname]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const spSearch = params.get("search");
    if (spSearch !== null) {
      setGlobalSearch(spSearch);
    } else if (location.pathname === "/" || location.pathname === "/dashboard") {
      setGlobalSearch("");
      setSearchOptions([]);
      setSearchOpen(false);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    const refreshBadge = () => {
      void fetchDashboardSummary()
        .then((res) => {
          setAlertCount(res.kpis.action_required);
          const items: Array<{
            id: string;
            dotColor: string;
            title: string;
            time: string;
            to: string;
          }> = [];

          // 1. Amber: Approval Pending confirmation count
          const confirmCount = res.kpis.approval_pending || res.kpis.action_required;
          items.push({
            id: "confirm-pending",
            dotColor: "#D97706",
            title: `${confirmCount} ${confirmCount === 1 ? "case" : "cases"} awaiting your confirmation`,
            time: "3 min ago",
            to:
              res.kpis.approval_pending > 0
                ? "/?status=Approval%20Pending"
                : "/?status=Action%20Required",
          });

          // 2. Green: Most recent confirmed / completed case from live activity
          const confirmedEvent = res.recent_activity.find(
            (ev) => ev.event_type === "final_approval_completed",
          );
          if (confirmedEvent) {
            items.push({
              id: `confirmed-${confirmedEvent.id}`,
              dotColor: "#16A34A",
              title: `${confirmedEvent.actor_name} confirmed ${confirmedEvent.so_number || "a service order"}`,
              time: formatRelativeTime(confirmedEvent.created_at) || "22 min ago",
              to: confirmedEvent.so_number
                ? `/service-orders/${confirmedEvent.so_number}`
                : "/",
            });
          } else {
            items.push({
              id: "confirmed-summary",
              dotColor: "#16A34A",
              title: `${res.kpis.review_completed_today} cases marked reviewed today`,
              time: "22 min ago",
              to: "/?status=Review%20Completed",
            });
          }

          // 3. Red: Most recent exception / flagged case from live activity
          const exceptionEvent = res.recent_activity.find(
            (ev) =>
              ev.event_type === "exception_detected" ||
              ev.event_type === "exception_reopened" ||
              ev.event_type === "stage_failed",
          );
          if (exceptionEvent) {
            items.push({
              id: `exception-${exceptionEvent.id}`,
              dotColor: "#DC2626",
              title: exceptionEvent.so_number
                ? `Exception flagged on ${exceptionEvent.so_number}`
                : exceptionEvent.summary,
              time: formatRelativeTime(exceptionEvent.created_at) || "1 hr ago",
              to: exceptionEvent.so_number
                ? `/service-orders/${exceptionEvent.so_number}`
                : "/?status=Action%20Required",
            });
          } else if (res.kpis.action_required > 0) {
            items.push({
              id: "exception-summary",
              dotColor: "#DC2626",
              title: `${res.kpis.action_required} action-required exception${res.kpis.action_required === 1 ? "" : "s"} open`,
              time: "1 hr ago",
              to: "/?status=Action%20Required",
            });
          }

          // 4. Blue: Agent activity completion summary
          const completedAi = res.kpis.ai_processing_count;
          items.push({
            id: "agent-summary",
            dotColor: "#2563EB",
            title: `Validation Agent completed ${completedAi} ${completedAi === 1 ? "case" : "cases"} today`,
            time: "3 hr ago",
            to: "/agent-activity",
          });

          setNotifications(items);
        })
        .catch(() => {
          setAlertCount(0);
        });
    };

    refreshBadge();
    window.addEventListener("trinet:dashboard-updated", refreshBadge);
    return () => window.removeEventListener("trinet:dashboard-updated", refreshBadge);
  }, [location.pathname]);

  useEffect(() => {
    const trimmed = globalSearch.trim();
    if (!trimmed) {
      setSearchOptions([]);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      void fetchServiceOrders({ search: trimmed, page: 1, page_size: 8 })
        .then((res) => {
          if (!cancelled) setSearchOptions(res.items);
        })
        .catch(() => {
          if (!cancelled) setSearchOptions([]);
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [globalSearch]);

  const runSearchNavigation = (rawQuery: string) => {
    const q = rawQuery.trim();
    setSearchOpen(false);
    if (!q) {
      navigate("/");
      return;
    }
    setGlobalSearch(q);
    const exactMatch = searchOptions.find(
      (opt) => opt.so_number.toLowerCase() === q.toLowerCase(),
    );
    if (exactMatch) {
      setGlobalSearch(exactMatch.so_number);
      navigate(`/service-orders/${exactMatch.so_number}`);
    } else {
      navigate(`/?search=${encodeURIComponent(q)}`);
    }
  };

  const handleGlobalSearchSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    runSearchNavigation(globalSearch);
  };

  const submitAskQuery = async (raw: string) => {
    const q = raw.trim();
    if (!q || askLoading) return;
    setQuestion("");
    setAskMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: q },
    ]);
    setAskLoading(true);
    const queryWithContext =
      askContext && !q.toLowerCase().includes(askContext.toLowerCase())
        ? `${askContext}: ${q}`
        : q;
    try {
      const res = await askAssistant(queryWithContext);
      setAskMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.answer,
          related: res.related_so_numbers,
        },
      ]);
    } catch (err) {
      setAskMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Failed to query assistant.",
          isError: true,
        },
      ]);
    } finally {
      setAskLoading(false);
    }
  };

  const handleAskSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitAskQuery(question);
  };

  const drawerWidth = collapsed ? DRAWER_COLLAPSED : DRAWER_WIDTH;

  const isSelected = (to: string) => {
    if (to === "/") {
      return (
        location.pathname === "/" ||
        location.pathname === "/dashboard" ||
        location.pathname.startsWith("/service-orders")
      );
    }
    return location.pathname.startsWith(to);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100vh", bgcolor: "background.default" }}>
      {/* Full-width top chrome matching screenshots */}
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: "#FFFFFF",
          color: "#0F172A",
          borderBottom: `1px solid ${TRINET_BORDER}`,
          zIndex: (t) => (askOpen ? t.zIndex.appBar : t.zIndex.drawer + 1),
        }}
      >
        <Toolbar
          variant="dense"
          sx={{
            minHeight: 50,
            height: 50,
            px: "14px !important",
            justifyContent: "space-between",
            gap: 2,
          }}
        >
          <TriNetLogo collapsed={false} />

          <Stack direction="row" spacing={1.25} alignItems="center">
            <Box component="form" onSubmit={handleGlobalSearchSubmit} sx={{ width: { xs: 170, sm: 260 } }}>
              <Autocomplete<ServiceOrder, false, false, false>
                size="small"
                popupIcon={null}
                open={searchOpen && globalSearch.trim().length > 0}
                onOpen={() => setSearchOpen(true)}
                onClose={() => setSearchOpen(false)}
                options={searchOptions}
                loading={searchLoading}
                filterOptions={(x) => x}
                inputValue={globalSearch}
                onInputChange={(_, value, reason) => {
                  if (reason === "input") {
                    setGlobalSearch(value);
                    if (value.trim().length > 0) setSearchOpen(true);
                  } else if (reason === "clear") {
                    setGlobalSearch("");
                    setSearchOptions([]);
                    setSearchOpen(false);
                    if (location.search.includes("search=")) navigate("/");
                  }
                }}
                onChange={(_, value) => {
                  if (value) {
                    setSearchOpen(false);
                    setGlobalSearch(value.so_number);
                    navigate(`/service-orders/${value.so_number}`);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    const highlighted = document.querySelector(
                      '.MuiAutocomplete-option[aria-selected="true"], .MuiAutocomplete-option.Mui-focused',
                    );
                    if (!highlighted) {
                      event.preventDefault();
                      event.stopPropagation();
                      runSearchNavigation(globalSearch);
                    }
                  }
                }}
                getOptionLabel={(option) => option.so_number}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                noOptionsText={searchLoading ? "Searching..." : "No matching service order"}
                loadingText="Searching service orders..."
                renderOption={(props, option) => (
                  <Box
                    component="li"
                    {...props}
                    key={option.id}
                    sx={{
                      display: "flex !important",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 1.5,
                      py: "8px !important",
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} sx={{ color: "#2563EB" }}>
                        {option.so_number}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap display="block">
                        {option.employee_name} &middot; {option.client_entity} &middot; {option.state}
                      </Typography>
                    </Box>
                    <StatusPill status={option.status} />
                  </Box>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Search service orders..."
                    InputProps={{
                      ...params.InputProps,
                      startAdornment: (
                        <InputAdornment position="start" sx={{ mr: 0.25 }}>
                          <SearchIcon sx={{ fontSize: 15, color: "#94A3B8" }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <>
                          {searchLoading ? <CircularProgress color="inherit" size={14} /> : null}
                          {params.InputProps.endAdornment}
                        </>
                      ),
                    }}
                    sx={{
                      "& .MuiOutlinedInput-root": {
                        bgcolor: "#F8F9FB",
                        borderRadius: "999px",
                        fontSize: "0.78rem",
                        height: 30,
                        py: 0,
                        "& fieldset": { borderColor: TRINET_BORDER },
                      },
                    }}
                  />
                )}
              />
            </Box>

            <Button
              size="small"
              startIcon={<AutoAwesomeIcon sx={{ fontSize: "13px !important", color: "#9333EA" }} />}
              onClick={() => setAskOpen(true)}
              sx={{
                borderRadius: "999px",
                height: 28,
                px: 1.4,
                fontSize: "0.74rem",
                fontWeight: 600,
                color: "#6B21A8",
                bgcolor: "#FFFFFF",
                border: "1px solid transparent",
                backgroundImage:
                  "linear-gradient(#FFFFFF, #FFFFFF), linear-gradient(90deg, #9333EA, #F97316)",
                backgroundOrigin: "border-box",
                backgroundClip: "padding-box, border-box",
                "&:hover": {
                  backgroundImage:
                    "linear-gradient(#FAF5FF, #FAF5FF), linear-gradient(90deg, #7E22CE, #EA580C)",
                },
              }}
            >
              Ask AI
            </Button>

            <Tooltip title={Boolean(notifAnchor) ? "" : "Notifications"}>
              <IconButton
                size="small"
                onClick={(e) => setNotifAnchor(e.currentTarget)}
                aria-label="Notifications"
                sx={{
                  color: "#475569",
                  width: 32,
                  height: 32,
                  border: Boolean(notifAnchor)
                    ? "1.5px solid #0F172A"
                    : "1.5px solid transparent",
                  "&:hover": { bgcolor: "#F8FAFC" },
                }}
              >
                <Badge
                  variant={alertCount > 0 ? "dot" : "standard"}
                  invisible={alertCount === 0}
                  color="primary"
                  sx={{
                    "& .MuiBadge-dot": {
                      width: 6,
                      height: 6,
                      minWidth: 6,
                      top: 2,
                      right: 2,
                    },
                  }}
                >
                  <NotificationsNoneOutlinedIcon sx={{ fontSize: 18 }} />
                </Badge>
              </IconButton>
            </Tooltip>

            <Popover
              open={Boolean(notifAnchor)}
              anchorEl={notifAnchor}
              onClose={() => setNotifAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              PaperProps={{
                sx: {
                  width: 300,
                  mt: 1,
                  borderRadius: "10px",
                  border: `1px solid ${TRINET_BORDER}`,
                  boxShadow: "0 12px 32px rgba(10, 37, 64, 0.14)",
                  overflow: "hidden",
                },
              }}
            >
              <Typography
                sx={{
                  fontSize: "11px",
                  fontWeight: 600,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  color: "#64748B",
                  px: 2,
                  pt: 1.75,
                  pb: 1,
                }}
              >
                Notifications
              </Typography>
              {notifications.length === 0 ? (
                <Typography
                  sx={{
                    fontSize: "12.5px",
                    color: "#64748B",
                    px: 2,
                    py: 2,
                    borderTop: "1px solid #F1F5F9",
                  }}
                >
                  No new notifications.
                </Typography>
              ) : (
                notifications.map((item) => (
                  <Box
                    key={item.id}
                    onClick={() => {
                      setNotifAnchor(null);
                      navigate(item.to);
                    }}
                    sx={{
                      display: "flex",
                      gap: "11px",
                      px: 2,
                      py: 1.25,
                      borderTop: "1px solid #F1F5F9",
                      cursor: "pointer",
                      "&:hover": { bgcolor: "#F8FAFC" },
                    }}
                  >
                    <Box
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: item.dotColor,
                        mt: "5px",
                        flexShrink: 0,
                      }}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        sx={{
                          fontSize: "12.5px",
                          color: "#0F172A",
                          lineHeight: 1.45,
                          fontWeight: 500,
                        }}
                      >
                        {item.title}
                      </Typography>
                      <Typography
                        sx={{
                          fontSize: "11px",
                          color: "#94A3B8",
                          mt: 0.25,
                        }}
                      >
                        {item.time}
                      </Typography>
                    </Box>
                  </Box>
                ))
              )}
            </Popover>

            <Box
              onClick={(e) => setProfileAnchor(e.currentTarget)}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.25,
                cursor: "pointer",
                pl: 0.25,
              }}
            >
              <Avatar
                sx={{
                  width: 26,
                  height: 26,
                  bgcolor: "#2B3D73",
                  fontSize: "0.68rem",
                  fontWeight: 700,
                }}
              >
                AG
              </Avatar>
              <KeyboardArrowDownIcon sx={{ fontSize: 14, color: "#64748B" }} />
            </Box>
            <Menu
              anchorEl={profileAnchor}
              open={Boolean(profileAnchor)}
              onClose={() => setProfileAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              PaperProps={{
                sx: {
                  minWidth: 215,
                  mt: 0.9,
                  borderRadius: 2.5,
                  border: `1px solid ${TRINET_BORDER}`,
                  boxShadow: "0 10px 25px rgba(15, 23, 42, 0.08)",
                  py: 0.5,
                },
              }}
            >
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ px: 2, py: 1.25 }}>
                <Avatar
                  sx={{
                    width: 30,
                    height: 30,
                    bgcolor: "#2B3D73",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  AG
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A", lineHeight: 1.25 }}>
                    Alicia Gomez
                  </Typography>
                  <Typography sx={{ fontSize: "0.68rem", color: "#64748B" }} noWrap>
                    agomez@trinet.com
                  </Typography>
                </Box>
              </Stack>
              <Divider sx={{ my: 0.25 }} />
              <MenuItem
                onClick={() => {
                  setProfileAnchor(null);
                  setProfileDialogOpen(true);
                }}
                sx={{ fontSize: "0.76rem", fontWeight: 500, py: 0.9, px: 2, color: "#0F172A" }}
              >
                Profile
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setProfileAnchor(null);
                  setNotifDialogOpen(true);
                }}
                sx={{ fontSize: "0.76rem", fontWeight: 500, py: 0.9, px: 2, color: "#0F172A" }}
              >
                Notification Preferences
              </MenuItem>
              <Divider sx={{ my: 0.25 }} />
              <MenuItem
                onClick={() => {
                  setProfileAnchor(null);
                  setLogoutToast(true);
                }}
                sx={{ fontSize: "0.76rem", fontWeight: 600, py: 0.9, px: 2, color: TRINET_CRIMSON }}
              >
                Log Out
              </MenuItem>
            </Menu>
          </Stack>
        </Toolbar>
      </AppBar>

      {/* Body: sidebar + main content */}
      <Box sx={{ display: "flex", flexGrow: 1, minHeight: "calc(100vh - 50px)" }}>
        <Drawer
          variant="permanent"
          sx={{
            width: drawerWidth,
            flexShrink: 0,
            transition: "width 0.2s ease",
            "& .MuiDrawer-paper": {
              width: drawerWidth,
              top: 50,
              height: "calc(100% - 50px)",
              boxSizing: "border-box",
              borderRight: `1px solid ${TRINET_BORDER}`,
              bgcolor: "#FFFFFF",
              overflowX: "hidden",
              transition: "width 0.2s ease",
              display: "flex",
              flexDirection: "column",
            },
          }}
        >
          <Box sx={{ flexGrow: 1, overflowY: "auto", py: 1.5, px: collapsed ? 0 : 1 }}>
            {/* Collapsed slim icon rail matching screenshot */}
            {collapsed ? (
              <Stack spacing={1} alignItems="center">
                <Tooltip
                  title="WSE Termination"
                  placement="right"
                  componentsProps={{
                    tooltip: {
                      sx: {
                        bgcolor: "#0F172A",
                        color: "#FFFFFF",
                        fontSize: "0.7rem",
                        fontWeight: 600,
                        px: 1.25,
                        py: 0.6,
                        borderRadius: 1.25,
                      },
                    },
                  }}
                >
                  <Box
                    component={RouterLink}
                    to="/"
                    sx={{
                      width: "100%",
                      display: "flex",
                      justifyContent: "center",
                      borderLeft: `2.5px solid ${TRINET_CRIMSON}`,
                      py: 0.25,
                    }}
                  >
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: 1.5,
                        bgcolor: "#FEF2F2",
                        color: TRINET_CRIMSON,
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      <AssignmentTurnedInOutlinedIcon sx={{ fontSize: 17 }} />
                    </Box>
                  </Box>
                </Tooltip>
                {UPCOMING_SECTIONS.map((mod) => (
                  <Tooltip
                    key={mod.key}
                    title={`${mod.label
                      .toLowerCase()
                      .replace(/\b\w/g, (c) => c.toUpperCase())} (Coming Soon)`}
                    placement="right"
                    componentsProps={{
                      tooltip: {
                        sx: {
                          bgcolor: "#0F172A",
                          color: "#FFFFFF",
                          fontSize: "0.7rem",
                          fontWeight: 500,
                          px: 1.25,
                          py: 0.6,
                          borderRadius: 1.25,
                        },
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: 1.5,
                        color: "#94A3B8",
                        display: "grid",
                        placeItems: "center",
                        cursor: "default",
                      }}
                    >
                      {mod.icon}
                    </Box>
                  </Tooltip>
                ))}
                <Divider sx={{ width: "60%", my: 0.5 }} />
                <Tooltip
                  title="Settings"
                  placement="right"
                  componentsProps={{
                    tooltip: {
                      sx: {
                        bgcolor: "#0F172A",
                        color: "#FFFFFF",
                        fontSize: "0.7rem",
                        fontWeight: 500,
                        px: 1.25,
                        py: 0.6,
                        borderRadius: 1.25,
                      },
                    },
                  }}
                >
                  <IconButton
                    component={RouterLink}
                    to="/settings"
                    size="small"
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: 1.5,
                      color: location.pathname === "/settings" ? TRINET_CRIMSON : "#64748B",
                      bgcolor: location.pathname === "/settings" ? "#FEF2F2" : "transparent",
                    }}
                  >
                    <SettingsOutlinedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                </Tooltip>
              </Stack>
            ) : (
              <>
                {/* WSE TERMINATION section */}
                <Box
                  onClick={() => setWseOpen((v) => !v)}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    px: 1.25,
                    py: 0.75,
                    cursor: "pointer",
                    mb: 0.25,
                    borderRadius: 1,
                    "&:hover": { bgcolor: "#F8FAFC" },
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <AssignmentTurnedInOutlinedIcon sx={{ fontSize: 16, color: TRINET_CRIMSON }} />
                    <Typography
                      sx={{
                        fontWeight: 600,
                        letterSpacing: "0.05em",
                        color: TRINET_CRIMSON,
                        fontSize: "11px",
                        textTransform: "uppercase",
                      }}
                    >
                      WSE Termination
                    </Typography>
                  </Stack>
                  {wseOpen ? (
                    <KeyboardArrowDownIcon sx={{ fontSize: 16, color: TRINET_CRIMSON }} />
                  ) : (
                    <ChevronRightIcon sx={{ fontSize: 16, color: "#64748B" }} />
                  )}
                </Box>

                <Collapse in={wseOpen}>
                  <List disablePadding sx={{ pl: 0.25 }}>
                    {PRIMARY_NAV.map((item) => {
                      const active = isSelected(item.to);
                      return (
                        <ListItemButton
                          key={item.to}
                          component={RouterLink}
                          to={item.to}
                          selected={active}
                          sx={{
                            borderRadius: 1.5,
                            mb: 0.35,
                            py: 0.75,
                            px: 1.25,
                            borderLeft: active ? `2.5px solid ${TRINET_CRIMSON}` : "2.5px solid transparent",
                            "&.Mui-selected": {
                              bgcolor: "#FEF2F2",
                              color: "#0F172A",
                              "& .MuiListItemIcon-root": { color: TRINET_CRIMSON },
                              "&:hover": { bgcolor: "#FEE2E2" },
                            },
                            "&:hover": { bgcolor: "#F8FAFC", color: "#0F172A" },
                          }}
                        >
                          <ListItemIcon
                            sx={{
                              minWidth: 30,
                              color: active ? TRINET_CRIMSON : "#475569",
                            }}
                          >
                            {item.icon}
                          </ListItemIcon>
                          <ListItemText
                            primary={item.label}
                            primaryTypographyProps={{
                              fontSize: "13.5px",
                              fontWeight: active ? 600 : 500,
                              color: active ? "#0F172A" : "#475569",
                              noWrap: true,
                            }}
                          />
                        </ListItemButton>
                      );
                    })}
                  </List>
                </Collapse>

                <Divider sx={{ my: 1.25 }} />

                {/* Upcoming Modules (matching reference .nav-group__head & .nav-item typography) */}
                {UPCOMING_SECTIONS.map((mod) => {
                  const open = upcomingOpen[mod.key] ?? false;
                  return (
                    <Box key={mod.key} sx={{ mb: 0.35 }}>
                      <Box
                        onClick={() =>
                          setUpcomingOpen((prev) => ({ ...prev, [mod.key]: !prev[mod.key] }))
                        }
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          px: 1.25,
                          py: 0.8,
                          cursor: "pointer",
                          borderRadius: 1,
                          color: "#64748B",
                          "&:hover": { bgcolor: "#F8FAFC", color: "#0F172A" },
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Box sx={{ color: "inherit", display: "flex" }}>
                            {mod.icon}
                          </Box>
                          <Typography
                            sx={{
                              fontWeight: 600,
                              letterSpacing: "0.05em",
                              color: "inherit",
                              fontSize: "11px",
                              textTransform: "uppercase",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {mod.label}
                          </Typography>
                        </Stack>
                        {open ? (
                          <KeyboardArrowDownIcon sx={{ fontSize: 16, color: "#64748B" }} />
                        ) : (
                          <ChevronRightIcon sx={{ fontSize: 16, color: "#94A3B8" }} />
                        )}
                      </Box>
                      <Collapse in={open}>
                        <Stack
                          direction="row"
                          spacing={1.25}
                          alignItems="center"
                          sx={{ pl: 3.5, pr: 1.25, py: 0.75, color: "#64748B" }}
                        >
                          <HourglassEmptyOutlinedIcon sx={{ fontSize: 16, color: "#64748B" }} />
                          <Typography
                            sx={{
                              fontSize: "13.5px",
                              fontWeight: 500,
                              color: "#475569",
                            }}
                          >
                            Coming Soon
                          </Typography>
                        </Stack>
                      </Collapse>
                    </Box>
                  );
                })}

                <Divider sx={{ my: 1.25 }} />

                <List disablePadding>
                  <ListItemButton
                    component={RouterLink}
                    to="/settings"
                    selected={location.pathname === "/settings"}
                    sx={{
                      borderRadius: 1.5,
                      py: 0.75,
                      px: 1.25,
                      borderLeft:
                        location.pathname === "/settings"
                          ? `2.5px solid ${TRINET_CRIMSON}`
                          : "2.5px solid transparent",
                      "&.Mui-selected": {
                        bgcolor: "#FEF2F2",
                        color: "#0F172A",
                        "& .MuiListItemIcon-root": { color: TRINET_CRIMSON },
                        "&:hover": { bgcolor: "#FEE2E2" },
                      },
                      "&:hover": { bgcolor: "#F8FAFC", color: "#0F172A" },
                    }}
                  >
                    <ListItemIcon
                      sx={{
                        minWidth: 30,
                        color: location.pathname === "/settings" ? TRINET_CRIMSON : "#475569",
                      }}
                    >
                      <SettingsOutlinedIcon sx={{ fontSize: 17 }} />
                    </ListItemIcon>
                    <ListItemText
                      primary="Settings"
                      primaryTypographyProps={{
                        fontSize: "13.5px",
                        fontWeight: location.pathname === "/settings" ? 600 : 500,
                        color: location.pathname === "/settings" ? "#0F172A" : "#475569",
                      }}
                    />
                  </ListItemButton>
                </List>
              </>
            )}
          </Box>

          <Divider />
          <Box sx={{ p: 0.75, display: "flex", justifyContent: collapsed ? "center" : "flex-start" }}>
            <Button
              size="small"
              color="inherit"
              onClick={() => setCollapsed((prev) => !prev)}
              startIcon={collapsed ? undefined : <ChevronLeftIcon sx={{ fontSize: 15 }} />}
              sx={{ color: "#64748B", fontSize: "0.74rem", minWidth: 0, px: 1 }}
            >
              {collapsed ? <ChevronRightIcon sx={{ fontSize: 16 }} /> : "Collapse"}
            </Button>
          </Box>
        </Drawer>

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            px: { xs: 2, md: 3 },
            py: { xs: 2, md: 2.5 },
            width: "100%",
            minWidth: 0,
          }}
        >
          <Outlet />
        </Box>
      </Box>

      {/* Profile Dialog */}
      <Dialog
        open={profileDialogOpen}
        onClose={() => setProfileDialogOpen(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2.5, border: `1px solid ${TRINET_BORDER}` } }}
      >
        <DialogTitle sx={{ fontSize: "0.95rem", fontWeight: 700, pb: 1 }}>Profile</DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
            <Avatar sx={{ width: 42, height: 42, bgcolor: "#2B3D73", fontWeight: 700 }}>AG</Avatar>
            <Box>
              <Typography sx={{ fontSize: "0.9rem", fontWeight: 700 }}>Alicia Gomez</Typography>
              <Typography sx={{ fontSize: "0.74rem", color: "#64748B" }}>
                agomez@trinet.com
              </Typography>
            </Box>
          </Stack>
          <Stack spacing={1.25}>
            <Box>
              <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>Role</Typography>
              <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>Payroll Analyst</Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>Team</Typography>
              <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                WSE Termination Operations
              </Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: "0.66rem", color: "#94A3B8" }}>Mode</Typography>
              <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>
                Prepare-only / Non-posting
              </Typography>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button
            size="small"
            color="inherit"
            startIcon={<MonitorHeartOutlinedIcon sx={{ fontSize: 15 }} />}
            onClick={() => {
              setProfileDialogOpen(false);
              navigate("/system-status");
            }}
          >
            System Status
          </Button>
          <Button size="small" variant="contained" onClick={() => setProfileDialogOpen(false)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* Notification Preferences Dialog */}
      <Dialog
        open={notifDialogOpen}
        onClose={() => setNotifDialogOpen(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 2.5, border: `1px solid ${TRINET_BORDER}` } }}
      >
        <DialogTitle sx={{ fontSize: "0.95rem", fontWeight: 700, pb: 1 }}>
          Notification Preferences
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 1.5 }}>
          <Stack spacing={0.75}>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={notifPrefs.actionRequired}
                  onChange={() => toggleNotifPref("actionRequired")}
                />
              }
              label={<Typography sx={{ fontSize: "0.78rem" }}>Action Required alerts</Typography>}
            />
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={notifPrefs.approvalPending}
                  onChange={() => toggleNotifPref("approvalPending")}
                />
              }
              label={<Typography sx={{ fontSize: "0.78rem" }}>Approval Pending digests</Typography>}
            />
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={notifPrefs.escalations}
                  onChange={() => toggleNotifPref("escalations")}
                />
              }
              label={<Typography sx={{ fontSize: "0.78rem" }}>Exception escalations</Typography>}
            />
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={notifPrefs.reviewCompleted}
                  onChange={() => toggleNotifPref("reviewCompleted")}
                />
              }
              label={
                <Typography sx={{ fontSize: "0.78rem" }}>Final review confirmations</Typography>
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button size="small" variant="contained" onClick={() => setNotifDialogOpen(false)}>
            Done
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={logoutToast}
        autoHideDuration={3500}
        onClose={() => setLogoutToast(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity="info" onClose={() => setLogoutToast(false)}>
          Local demo session — authentication is not enabled in this environment.
        </Alert>
      </Snackbar>

      {/* Ask AI Right Slide-Over Panel matching reference aiPanel */}
      <Drawer
        anchor="right"
        open={askOpen}
        onClose={() => setAskOpen(false)}
        sx={{ zIndex: (t) => t.zIndex.modal }}
        slotProps={{
          backdrop: {
            sx: {
              bgcolor: "rgba(15, 23, 42, 0.36)",
            },
          },
          paper: {
            sx: {
              zIndex: (t) => t.zIndex.modal,
              width: { xs: "100vw", sm: 400 },
              top: { xs: 0, sm: 12 },
              right: { xs: 0, sm: 12 },
              bottom: { xs: 0, sm: 12 },
              height: { xs: "100%", sm: "calc(100% - 24px)" },
              borderRadius: { xs: 0, sm: "16px" },
              p: { xs: 0, sm: "1.5px" },
              background:
                "linear-gradient(135deg, rgba(147, 51, 234, 0.5) 0%, rgba(249, 115, 22, 0.5) 100%)",
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.22)",
            },
          },
        }}
      >
        <Box
          sx={{
            bgcolor: "#FFFFFF",
            borderRadius: { xs: 0, sm: "14.5px" },
            display: "flex",
            flexDirection: "column",
            height: "100%",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ px: 2.25, py: 1.75, borderBottom: "1px solid #F1F5F9" }}
          >
            <Typography
              sx={{
                fontSize: "13.5px",
                fontWeight: 600,
                background: "linear-gradient(90deg, #9333EA, #F97316)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              ✦ Ask AI
            </Typography>
            <IconButton
              size="small"
              onClick={() => setAskOpen(false)}
              aria-label="Close Ask AI"
              sx={{ color: "#475569", "&:hover": { color: "#0F172A", bgcolor: "#F1F5F9" } }}
            >
              <CloseIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>

          {/* Messages */}
          <Stack
            spacing={1.5}
            sx={{ flexGrow: 1, overflowY: "auto", px: 2.25, py: 2 }}
          >
            {askMessages.map((msg) =>
              msg.role === "user" ? (
                <Box
                  key={msg.id}
                  sx={{
                    alignSelf: "flex-end",
                    maxWidth: "85%",
                    px: 1.6,
                    py: 1.1,
                    borderRadius: "12px 12px 2px 12px",
                    bgcolor: "#0F172A",
                    color: "#FFFFFF",
                  }}
                >
                  <Typography sx={{ fontSize: "12.5px", lineHeight: 1.5 }}>
                    {msg.text}
                  </Typography>
                </Box>
              ) : (
                <Stack
                  key={msg.id}
                  direction="row"
                  spacing={1.25}
                  alignItems="flex-start"
                  sx={{ maxWidth: "95%" }}
                >
                  <Box
                    sx={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      flexShrink: 0,
                      display: "grid",
                      placeItems: "center",
                      color: "#FFFFFF",
                      background: "linear-gradient(135deg, #8B5CF6 0%, #EC4899 55%, #F97316 100%)",
                      boxShadow: "0 2px 6px rgba(139, 92, 246, 0.25)",
                      mt: 0.25,
                    }}
                  >
                    <AutoAwesomeIcon sx={{ fontSize: 15 }} />
                  </Box>
                  <Box
                    sx={{
                      px: 1.6,
                      py: 1.2,
                      borderRadius: "12px",
                      bgcolor: msg.isError ? "#FEF2F2" : "#F8FAFC",
                      color: msg.isError ? "#B91C1C" : "#334155",
                      border: `1px solid ${msg.isError ? "#FECACA" : "#F1F5F9"}`,
                    }}
                  >
                    <Typography sx={{ fontSize: "12.5px", lineHeight: 1.55 }}>
                      {msg.text}
                    </Typography>
                    {msg.related && msg.related.length > 0 && (
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" sx={{ mt: 1 }}>
                        {msg.related.map((soNum) => (
                          <Button
                            key={soNum}
                            size="small"
                            variant="outlined"
                            onClick={() => {
                              setAskOpen(false);
                              navigate(`/service-orders/${soNum}`);
                            }}
                            sx={{
                              height: 24,
                              fontSize: "11px",
                              px: 1,
                              borderColor: "#CBD5E1",
                              color: "#2563EB",
                              bgcolor: "#FFFFFF",
                            }}
                          >
                            Open {soNum}
                          </Button>
                        ))}
                      </Stack>
                    )}
                  </Box>
                </Stack>
              ),
            )}
            {askLoading && (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 0.5 }}>
                <CircularProgress size={14} sx={{ color: "#9333EA" }} />
                <Typography sx={{ fontSize: "12px", color: "#64748B" }}>
                  Querying live records...
                </Typography>
              </Stack>
            )}
          </Stack>

          {/* Suggestion Chips */}
          <Stack
            direction="row"
            spacing={0.75}
            flexWrap="wrap"
            useFlexGap
            sx={{ px: 2.25, pb: 1.25 }}
          >
            {ASK_AI_CHIPS.map((chip) => (
              <Button
                key={chip}
                size="small"
                disabled={askLoading}
                onClick={() => void submitAskQuery(chip)}
                sx={{
                  borderRadius: "999px",
                  height: 28,
                  px: 1.4,
                  fontSize: "11.5px",
                  fontWeight: 500,
                  bgcolor: "#EFF6FF",
                  border: "1px solid #DBEAFE",
                  color: "#2563EB",
                  "&:hover": { borderColor: "#93C5FD", bgcolor: "#DBEAFE", color: "#1D4ED8" },
                }}
              >
                {chip}
              </Button>
            ))}
          </Stack>

          {/* Context Bar (shown when viewing a Service Order, dismissible via Remove context) */}
          {askContext && (
            <Stack
              direction="row"
              alignItems="center"
              spacing={0.75}
              sx={{
                px: 2.25,
                py: 0.75,
                bgcolor: "#F8FAFC",
                borderTop: "1px solid #F1F5F9",
              }}
            >
              <SubdirectoryArrowRightIcon sx={{ fontSize: 14, color: "#64748B", flexShrink: 0 }} />
              <Typography
                sx={{ fontSize: "11.5px", color: "#475569", fontWeight: 500, flexGrow: 1 }}
                noWrap
              >
                Context: {askContext}
              </Typography>
              <IconButton
                size="small"
                onClick={() => setAskContext(null)}
                aria-label="Remove context"
                sx={{
                  p: 0.25,
                  color: "#64748B",
                  "&:hover": { color: "#0F172A", bgcolor: "#E2E8F0" },
                }}
              >
                <CloseIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </Stack>
          )}

          {/* Input Bar */}
          <Box
            component="form"
            onSubmit={handleAskSubmit}
            sx={{
              px: 2.25,
              py: 1.5,
              borderTop: "1px solid #F1F5F9",
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            <TextField
              fullWidth
              size="small"
              placeholder="Ask anything..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              sx={{
                "& .MuiOutlinedInput-root": {
                  borderRadius: "10px",
                  bgcolor: "#FFFFFF",
                  fontSize: "12.5px",
                  height: 36,
                  "& fieldset": { borderColor: "#E2E8F0" },
                  "&:hover fieldset": { borderColor: "#CBD5E1" },
                  "&.Mui-focused fieldset": { borderColor: "#9333EA", borderWidth: "1px" },
                },
              }}
            />
            <IconButton
              type="submit"
              disabled={!question.trim() || askLoading}
              aria-label="Send"
              sx={{
                width: 36,
                height: 36,
                borderRadius: "10px",
                background: question.trim()
                  ? "linear-gradient(135deg, #9333EA 0%, #F97316 100%)"
                  : "linear-gradient(135deg, rgba(147, 51, 234, 0.38) 0%, rgba(249, 115, 22, 0.38) 100%)",
                color: "#FFFFFF",
                "&:hover": {
                  background: "linear-gradient(135deg, #7E22CE 0%, #EA580C 100%)",
                },
                "&.Mui-disabled": {
                  background:
                    "linear-gradient(135deg, rgba(147, 51, 234, 0.38) 0%, rgba(249, 115, 22, 0.38) 100%)",
                  color: "#FFFFFF",
                },
              }}
            >
              <SendIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        </Box>
      </Drawer>
    </Box>
  );
}
