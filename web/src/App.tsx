import { Navigate, Route, Routes } from "react-router-dom";
import { ConfigMissing } from "./components/ConfigMissing";
import { PublicOnly, RequireAuth } from "./components/Guards";
import { Layout } from "./components/Layout";
import { Toasts } from "./components/Toasts";
import { envResult } from "./env";
import Dashboard from "./pages/Dashboard";
import ForgotPassword from "./pages/ForgotPassword";
import ImageTool from "./pages/ImageTool";
import Login from "./pages/Login";
import NavigationPage from "./pages/Navigation";
import Register from "./pages/Register";
import ResetPassword from "./pages/ResetPassword";
import Security from "./pages/Security";

export default function App() {
  if (!envResult.ok) return <ConfigMissing />;
  return (
    <>
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<RequireAuth />}>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/navigation" element={<NavigationPage />} />
            <Route path="/detection" element={<ImageTool key="detection" service="detection" />} />
            <Route path="/safety" element={<ImageTool key="safety" service="safety" />} />
            <Route path="/security" element={<Security />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <Toasts />
    </>
  );
}
