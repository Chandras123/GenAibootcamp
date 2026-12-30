import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { fetchHealthStatus } from "../api/healthApi";
import type { HealthResponse } from "../types/health";

export function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHealthStatus();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(
        err instanceof Error ? err.message : "Unable to reach the backend API.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" fontWeight={600} gutterBottom>
          System Status
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Base FastAPI + React (TypeScript, Vite, MUI) + PostgreSQL starter.
        </Typography>
      </Box>

      <Card elevation={2}>
        <CardContent>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mb: 2 }}
          >
            <Typography variant="h6">Backend &amp; Database Health</Typography>
            <Button
              variant="outlined"
              size="small"
              startIcon={<RefreshIcon />}
              onClick={() => void loadHealth()}
              disabled={loading}
            >
              Refresh
            </Button>
          </Stack>

          <Divider sx={{ mb: 2 }} />

          {loading && (
            <Stack direction="row" spacing={2} alignItems="center" sx={{ py: 2 }}>
              <CircularProgress size={24} />
              <Typography color="text.secondary">
                Checking backend status...
              </Typography>
            </Stack>
          )}

          {!loading && error && (
            <Alert severity="error" icon={<ErrorOutlineIcon />}>
              {error}
            </Alert>
          )}

          {!loading && health && (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" color="text.secondary">
                  API Status:
                </Typography>
                <Chip
                  icon={
                    health.status === "ok" ? (
                      <CheckCircleOutlineIcon />
                    ) : (
                      <ErrorOutlineIcon />
                    )
                  }
                  label={health.status.toUpperCase()}
                  color={health.status === "ok" ? "success" : "warning"}
                  size="small"
                />
              </Stack>

              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2" color="text.secondary">
                  Database:
                </Typography>
                <Chip
                  label={health.database.status.toUpperCase()}
                  color={
                    health.database.status === "connected" ? "success" : "error"
                  }
                  size="small"
                />
                <Typography variant="body2" color="text.secondary">
                  ({health.database.message})
                </Typography>
              </Stack>

              <Typography variant="body2" color="text.secondary">
                Service: {health.service} &middot; Version: {health.version}{" "}
                &middot; Environment: {health.environment}
              </Typography>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
