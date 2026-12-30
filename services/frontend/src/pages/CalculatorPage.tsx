import CalculateIcon from "@mui/icons-material/Calculate";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { type FormEvent, useState } from "react";
import { calculate } from "../api/calculatorApi";
import type {
  CalculatorOperation,
  CalculatorResponse,
} from "../types/calculator";

const OPERATION_LABELS: Record<CalculatorOperation, string> = {
  add: "Add (+)",
  subtract: "Subtract (−)",
  multiply: "Multiply (×)",
  divide: "Divide (÷)",
};

const OPERATION_SYMBOLS: Record<CalculatorOperation, string> = {
  add: "+",
  subtract: "−",
  multiply: "×",
  divide: "÷",
};

export function CalculatorPage() {
  const [firstNumber, setFirstNumber] = useState("10");
  const [secondNumber, setSecondNumber] = useState("5");
  const [operation, setOperation] = useState<CalculatorOperation>("add");
  const [response, setResponse] = useState<CalculatorResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setResponse(null);

    const a = Number(firstNumber);
    const b = Number(secondNumber);

    if (firstNumber.trim() === "" || secondNumber.trim() === "" || Number.isNaN(a) || Number.isNaN(b)) {
      setError("Please enter valid numbers.");
      return;
    }

    setLoading(true);
    try {
      const data = await calculate({ a, b, operation });
      setResponse(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to call calculator API.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h4" fontWeight={600} gutterBottom>
          Calculator
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Sends calculations to the FastAPI backend via{" "}
          <code>POST /api/v1/calculator/calculate</code>.
        </Typography>
      </Box>

      <Card elevation={2}>
        <CardContent>
          <Stack component="form" spacing={3} onSubmit={(e) => void handleSubmit(e)}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="First Number"
                type="number"
                inputProps={{ step: "any" }}
                value={firstNumber}
                onChange={(e) => setFirstNumber(e.target.value)}
                fullWidth
                required
              />

              <FormControl fullWidth>
                <InputLabel id="operation-label">Operation</InputLabel>
                <Select
                  labelId="operation-label"
                  label="Operation"
                  value={operation}
                  onChange={(e) =>
                    setOperation(e.target.value as CalculatorOperation)
                  }
                >
                  {(Object.keys(OPERATION_LABELS) as CalculatorOperation[]).map(
                    (op) => (
                      <MenuItem key={op} value={op}>
                        {OPERATION_LABELS[op]}
                      </MenuItem>
                    ),
                  )}
                </Select>
              </FormControl>

              <TextField
                label="Second Number"
                type="number"
                inputProps={{ step: "any" }}
                value={secondNumber}
                onChange={(e) => setSecondNumber(e.target.value)}
                fullWidth
                required
              />
            </Stack>

            <Box>
              <Button
                type="submit"
                variant="contained"
                startIcon={
                  loading ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    <CalculateIcon />
                  )
                }
                disabled={loading}
              >
                Calculate
              </Button>
            </Box>

            {(response || error) && <Divider />}

            {error && <Alert severity="error">{error}</Alert>}

            {response && (
              <Alert severity="success">
                <Typography variant="subtitle1" fontWeight={600}>
                  {response.a} {OPERATION_SYMBOLS[response.operation]}{" "}
                  {response.b} = {response.result}
                </Typography>
              </Alert>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
