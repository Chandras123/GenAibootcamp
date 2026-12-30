import { createTheme } from "@mui/material/styles";

export const TRINET_CRIMSON = "#DC2626";
export const TRINET_CRIMSON_DARK = "#B91C1C";
export const TRINET_ORANGE = "#E85A2C";
export const TRINET_ORANGE_DARK = "#C9471D";
export const TRINET_BLUE = "#2563EB";
export const TRINET_NAVY = "#1E293B";
export const TRINET_BG = "#F8F9FB";
export const TRINET_BORDER = "#E6E9EF";

export const FONT_FAMILY = "'Poppins', sans-serif";
export const MONO_FONT_FAMILY = "'SF Mono', Consolas, monospace";

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: TRINET_CRIMSON,
      dark: TRINET_CRIMSON_DARK,
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: TRINET_BLUE,
    },
    success: {
      main: "#15803D",
      light: "#DCFCE7",
    },
    warning: {
      main: "#B45309",
      light: "#FEF3C7",
    },
    error: {
      main: "#DC2626",
      light: "#FEE2E2",
    },
    background: {
      default: TRINET_BG,
      paper: "#FFFFFF",
    },
    text: {
      primary: "#0F172A",
      secondary: "#64748B",
    },
    divider: TRINET_BORDER,
  },
  typography: {
    fontFamily: FONT_FAMILY,
    fontSize: 14,
    h4: {
      fontFamily: FONT_FAMILY,
      fontWeight: 600,
      fontSize: "22px",
      lineHeight: 1.3,
      letterSpacing: "-0.01em",
      color: "#0F172A",
    },
    h5: {
      fontFamily: FONT_FAMILY,
      fontWeight: 600,
      fontSize: "18px",
      lineHeight: 1.35,
      letterSpacing: "-0.01em",
      color: "#0F172A",
    },
    h6: {
      fontFamily: FONT_FAMILY,
      fontWeight: 600,
      fontSize: "15px",
      lineHeight: 1.4,
      color: "#0F172A",
    },
    subtitle1: {
      fontFamily: FONT_FAMILY,
      fontWeight: 600,
      fontSize: "14px",
      lineHeight: 1.45,
    },
    subtitle2: {
      fontFamily: FONT_FAMILY,
      fontWeight: 600,
      fontSize: "13px",
      lineHeight: 1.45,
    },
    body1: {
      fontFamily: FONT_FAMILY,
      fontSize: "14px",
      lineHeight: 1.55,
    },
    body2: {
      fontFamily: FONT_FAMILY,
      fontSize: "13px",
      lineHeight: 1.5,
    },
    caption: {
      fontFamily: FONT_FAMILY,
      fontSize: "11.5px",
      lineHeight: 1.4,
    },
    button: {
      fontFamily: FONT_FAMILY,
      textTransform: "none",
      fontWeight: 600,
      fontSize: "13px",
    },
  },
  shape: {
    borderRadius: 10,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          fontFamily: FONT_FAMILY,
          fontSize: "14px",
          lineHeight: 1.55,
          WebkitFontSmoothing: "antialiased",
          MozOsxFontSmoothing: "grayscale",
        },
        button: {
          fontFamily: FONT_FAMILY,
        },
        input: {
          fontFamily: FONT_FAMILY,
        },
        textarea: {
          fontFamily: FONT_FAMILY,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          border: `1px solid ${TRINET_BORDER}`,
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.02)",
          backgroundImage: "none",
          borderRadius: 10,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          fontFamily: FONT_FAMILY,
          borderRadius: 7,
          boxShadow: "none",
          "&:hover": {
            boxShadow: "none",
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontFamily: FONT_FAMILY,
          fontSize: "10.5px",
          fontWeight: 600,
          letterSpacing: "0.05em",
          textTransform: "uppercase",
          color: "#64748B",
          backgroundColor: "#FAFBFD",
          borderBottom: `1px solid ${TRINET_BORDER}`,
          paddingTop: 10,
          paddingBottom: 10,
          whiteSpace: "nowrap",
        },
        body: {
          fontFamily: FONT_FAMILY,
          fontSize: "13px",
          fontWeight: 400,
          borderBottom: "1px solid #F1F5F9",
          paddingTop: 11,
          paddingBottom: 11,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontFamily: FONT_FAMILY,
          fontWeight: 600,
          fontSize: "11px",
        },
      },
    },
  },
});
