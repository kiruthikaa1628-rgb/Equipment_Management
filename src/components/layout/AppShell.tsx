import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarPlus,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getDepartmentBlockLabel } from '../../lib/blocks';
import { getFriendlyErrorMessage } from '../../lib/errors';
import type { ProfileWithDepartment } from '../../types/database';
import { RoleBadge } from '../ui/Badge';
import { toast } from '../ui/Toast';

interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  end?: boolean;
}

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function getUserAffiliationLabel(profile: ProfileWithDepartment | null): string {
  if (!profile) return '';
  const blockLabel = getDepartmentBlockLabel(profile.department?.code);
  const withBlock = (text: string) => (blockLabel ? `${text} · ${blockLabel}` : text);
  if (profile.role === 'department') {
    return profile.department?.code
      ? withBlock(`Department Admin (${profile.department.code})`)
      : 'Department Admin';
  }
  const typeLabel = profile.user_type === 'staff' ? 'Staff' : 'Student';
  return profile.department?.name ? withBlock(`${typeLabel}, ${profile.department.name}`) : typeLabel;
}

export function AppShell({ title, subtitle, headerAction, children }: AppShellProps) {
  const { profile, role, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const affiliationLabel = getUserAffiliationLabel(profile);

  const navItems: NavItem[] =
    role === 'department'
      ? [
          {
            label: 'Admin Dashboard',
            to: '/department',
            icon: <LayoutDashboard className="h-5 w-5" />,
            end: true,
          },
        ]
      : [
          {
            label: 'Equipment Catalog',
            to: '/user',
            icon: <LayoutDashboard className="h-5 w-5" />,
            end: true,
          },
          {
            label: 'My Bookings',
            to: '/user/bookings',
            icon: <CalendarPlus className="h-5 w-5" />,
          },
        ];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      toast.success('You have been logged out.');
      navigate('/', { replace: true });
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not log out. Please try again.'));
    } finally {
      setLoggingOut(false);
    }
  };

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col bg-brand-900 text-cream-100">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-brand-800 px-5 py-5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-brand-900 shadow-sm">
          {role === 'department' ? (
            <Building2 className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-cream-50">Equipment Management</p>
          <p className="truncate text-xs text-amber-300/90">KSRCE • Classroom System</p>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Main navigation" className="flex-1 space-y-1.5 px-3 py-4">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-l-4 border-amber-400 bg-brand-800 text-amber-300 shadow-sm'
                  : 'text-cream-100/85 hover:bg-brand-800/70 hover:text-cream-50'
              }`
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="border-t border-brand-800 p-4">
        <div className="mb-3 rounded-lg border border-brand-700 bg-brand-800/80 p-3">
          <p className="truncate text-sm font-semibold text-cream-50">
            {role === 'department' ? profile?.department?.name ?? profile?.full_name : profile?.full_name}
          </p>
          {affiliationLabel && (
            <p className="mt-0.5 truncate text-xs text-cream-200/80">{affiliationLabel}</p>
          )}
          <div className="mt-2">
            {role && <RoleBadge role={role} userType={profile?.user_type} />}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-transparent px-4 py-2 text-sm font-semibold text-amber-200 transition-colors hover:bg-amber-500 hover:text-brand-900 disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{loggingOut ? 'Logging out...' : 'Log out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream-100 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-brand-800 lg:bg-brand-900">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-brand-800 bg-brand-900 px-4 py-2.5 text-cream-50 shadow-sm lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-brand-700 text-cream-100 hover:bg-brand-800"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-cream-50">Equipment Management</p>
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs text-cream-200">
                {role === 'department' ? profile?.department?.name ?? profile?.full_name : profile?.full_name}
              </p>
              {role && <RoleBadge role={role} userType={profile?.user_type} />}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          aria-label="Log out"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-amber-200 hover:bg-brand-800 disabled:opacity-60"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-brand-900 shadow-xl">
            <div className="flex justify-end px-3 pt-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-cream-100 hover:bg-brand-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="-mt-3 flex-1 overflow-y-auto">
              {renderSidebarContent(() => setMobileMenuOpen(false))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="min-w-0 flex-1 lg:pl-64">
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-brand-900 sm:text-3xl">
                {title}
              </h1>
              {subtitle && <p className="mt-1 text-sm text-brand-700/80">{subtitle}</p>}
            </div>
            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
