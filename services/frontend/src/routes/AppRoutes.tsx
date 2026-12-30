import { Route, Routes } from "react-router-dom";
import { MainLayout } from "../components/layout/MainLayout";
import { AgentActivityPage } from "../pages/AgentActivityPage";
import { AnalyticsPage } from "../pages/AnalyticsPage";
import { AuditLogPage } from "../pages/AuditLogPage";
import { CalculatorPage } from "../pages/CalculatorPage";
import { DashboardPage } from "../pages/DashboardPage";
import { HomePage } from "../pages/HomePage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { ServiceOrderDetailPage } from "../pages/ServiceOrderDetailPage";
import { SettingsPage } from "../pages/SettingsPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/service-orders/:soNumber" element={<ServiceOrderDetailPage />} />
        <Route path="/agent-activity" element={<AgentActivityPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/audit-log" element={<AuditLogPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/system-status" element={<HomePage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
