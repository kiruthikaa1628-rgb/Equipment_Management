import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { RoleRoute } from './components/auth/RoleRoute';
import { AppToaster } from './components/ui/Toast';
import { AuthProvider } from './context/AuthContext';
import { DepartmentDashboardPage } from './pages/DepartmentDashboardPage';
import { DepartmentLoginPage } from './pages/DepartmentLoginPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { UserAuthPage } from './pages/UserAuthPage';
import { UserBookingsPage } from './pages/UserBookingsPage';
import { UserDashboardPage } from './pages/UserDashboardPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppToaster />
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<HomePage />} />
          <Route path="/login/user" element={<UserAuthPage />} />
          <Route path="/login/department" element={<DepartmentLoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
            {/* User routes (students & staff) */}
            <Route element={<RoleRoute allowedRole="user" />}>
              <Route path="/user" element={<UserDashboardPage />} />
              <Route path="/user/bookings" element={<UserBookingsPage />} />
            </Route>

            {/* Department routes */}
            <Route element={<RoleRoute allowedRole="department" />}>
              <Route path="/department" element={<DepartmentDashboardPage />} />
            </Route>
          </Route>

          {/* 404 fallback */}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
