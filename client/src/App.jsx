import { Navigate, Route, Routes, useOutletContext } from "react-router-dom";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";

import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./components/DashboardLayout";

import SalesData from "./pages/SalesData";
import ServiceData from "./pages/ServiceData";
import ChassisMaster from "./pages/ChassisMaster";
import UserManagement from "./pages/UserManagement";
import BranchManagement from "./pages/BranchManagement";
import SalesExcelImport from "./pages/SalesExcelImport";
import ModelManagement from "./pages/ModelManagement";
import ServiceExcelImport from "./pages/ServiceExcelImport";
import DmsRetail from "./pages/DmsRetail";
import ServiceAction from "./pages/ServiceAction";
import ServiceActionMaster from "./pages/ServiceActionMaster";
import ServiceActionExcelImport from "./pages/ServiceActionExcelImport";
import CaseStatusManagement from "./pages/CaseStatusManagement";
import FollowupDashboard from "./pages/FollowupDashboard";
import TelecallerDashboard from "./pages/TelecallerDashboard";
import TelecallerCalls from "./pages/TelecallerCalls";
import ReceptionTracker from "./pages/ReceptionTracker";
import ServiceAdviserManagement from "./pages/ServiceAdviserManagement";
import PsfDashboard from "./pages/PsfDashboard";
import PsfFollowupDashboard from "./pages/PsfFollowupDashboard";
import DailyVehicleStatus from "./pages/DailyVehicleStatus";
import CXMManagement from "./pages/CXMManagement";

function AdminOnly({ children }) {
  const { user } = useOutletContext();

  if (user?.role !== "admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />

          {/* GENERAL DATA */}
          <Route path="/sales-data" element={<SalesData />} />
          <Route path="/service-data" element={<ServiceData />} />
          <Route path="/chassis-master" element={<ChassisMaster />} />
          <Route path="/reception-tracker" element={<ReceptionTracker />} />
          <Route path="/dms-retail" element={<DmsRetail />} />
          <Route path="/service-action" element={<ServiceAction />} />
          <Route
            path="/service-action-master"
            element={<ServiceActionMaster />}
          />
          <Route
            path="/daily-vehicle-status"
            element={<DailyVehicleStatus />}
          />
          {/* PSF MANAGEMENT */}
          <Route path="/psf-dashboard" element={<PsfDashboard />} />

          <Route path="/psf-followups" element={<PsfFollowupDashboard />} />

          {/* ADMIN ONLY */}
          <Route
            path="/sales-import"
            element={
              <AdminOnly>
                <SalesExcelImport />
              </AdminOnly>
            }
          />

          <Route
            path="/service-import"
            element={
              <AdminOnly>
                <ServiceExcelImport />
              </AdminOnly>
            }
          />

          <Route
            path="/service-action-import"
            element={
              <AdminOnly>
                <ServiceActionExcelImport />
              </AdminOnly>
            }
          />

          <Route
            path="/case-status-management"
            element={
              <AdminOnly>
                <CaseStatusManagement />
              </AdminOnly>
            }
          />

          <Route
            path="/model-management"
            element={
              <AdminOnly>
                <ModelManagement />
              </AdminOnly>
            }
          />

          <Route
            path="/users"
            element={
              <AdminOnly>
                <UserManagement />
              </AdminOnly>
            }
          />

          <Route
            path="/branches"
            element={
              <AdminOnly>
                <BranchManagement />
              </AdminOnly>
            }
          />

          <Route
            path="/service-advisers"
            element={
              <AdminOnly>
                <ServiceAdviserManagement />
              </AdminOnly>
            }
          />

          <Route
            path="/cxm-management"
            element={
              <AdminOnly>
                <CXMManagement />
              </AdminOnly>
            }
          />

          {/* FOLLOW-UP AND TELECALLER */}
          <Route path="/followups" element={<FollowupDashboard />} />

          <Route
            path="/telecaller-dashboard"
            element={<TelecallerDashboard />}
          />

          <Route path="/telecaller-calls" element={<TelecallerCalls />} />
        </Route>
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default App;
