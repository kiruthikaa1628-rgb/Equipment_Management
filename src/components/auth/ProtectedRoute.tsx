import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { FullPageLoader } from '../ui/Spinner';

/**
 * Ensures the visitor has an active authenticated session and a loaded profile.
 * Logged-out visitors are redirected to "/" while preserving their intended destination
 * so login can return them right where they wanted to go.
 */
export function ProtectedRoute() {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader message="Checking your session..." />;
  }

  if (!session) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/" state={{ from }} replace />;
  }

  if (!profile) {
    return <FullPageLoader message="Loading your profile..." />;
  }

  return <Outlet />;
}
