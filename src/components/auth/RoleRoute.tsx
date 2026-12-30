import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import type { UserRole } from '../../types/database';
import { FullPageLoader } from '../ui/Spinner';

interface RoleRouteProps {
  allowedRole: UserRole;
}

/**
 * Ensures the authenticated user's database role matches the route group.
 * Department accounts visiting /user/* go to /department; user accounts visiting /department/* go to /user.
 */
export function RoleRoute({ allowedRole }: RoleRouteProps) {
  const { profile, loading } = useAuth();

  if (loading) {
    return <FullPageLoader message="Checking permissions..." />;
  }

  if (!profile) {
    return <Navigate to="/" replace />;
  }

  if (profile.role !== allowedRole) {
    const fallbackPath = profile.role === 'department' ? '/department' : '/user';
    return <Navigate to={fallbackPath} replace />;
  }

  return <Outlet />;
}
