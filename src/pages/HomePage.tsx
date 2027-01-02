import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowRight, Building2, MonitorPlay, Users } from 'lucide-react';
import { ConfigurationBanner } from '../components/shared/ConfigurationBanner';
import { FullPageLoader } from '../components/ui/Spinner';
import { useAuth } from '../hooks/useAuth';

interface LocationState {
  from?: string;
}

export function HomePage() {
  const { session, profile, loading, isRecoverySession } = useAuth();
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  if (loading) {
    return <FullPageLoader message="Loading..." />;
  }

  if (session && profile && !isRecoverySession) {
    const target = profile.role === 'department' ? '/department' : '/user';
    return <Navigate to={target} replace />;
  }

  const forwardState = state?.from ? { from: state.from } : undefined;

  return (
    <div className="flex min-h-screen flex-col bg-cream-100">
      <ConfigurationBanner />

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="w-full max-w-3xl">
          {/* Header */}
          <div className="mb-10 text-center sm:mb-12">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-md">
              <MonitorPlay className="h-8 w-8" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Equipment Management
            </h1>
            <p className="mt-3 text-base font-medium text-brand-700 sm:text-xl">
              Classroom Equipment Request System
            </p>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-600 sm:text-base">
              Browse department equipment, check live unit availability, and request items for your classes and events.
            </p>
          </div>

          {state?.from && (
            <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-center text-sm text-brand-900">
              Please log in to continue to the page you requested.
            </div>
          )}

          {/* Two Login Cards */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <Link
              to="/login/user"
              state={forwardState}
              className="group flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                <Users className="h-9 w-9" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">User Login</h2>
              <p className="mt-2 text-sm text-slate-600">
                For students and staff to browse department equipment, submit requests, and track approvals.
              </p>
              <span className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-brand-800">
                Continue as User
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>

            <Link
              to="/login/department"
              state={forwardState}
              className="group flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-700 group-hover:text-white">
                <Building2 className="h-9 w-9" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Department Login</h2>
              <p className="mt-2 text-sm text-slate-600">
                For department coordinators to manage inventory, accept or reject requests, and mark returns.
              </p>
              <span className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors group-hover:bg-brand-800">
                Continue as Department
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        All booking times are shown in India Standard Time (IST, UTC+05:30).
      </footer>
    </div>
  );
}
