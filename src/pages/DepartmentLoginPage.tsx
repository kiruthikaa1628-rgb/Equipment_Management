import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2 } from 'lucide-react';
import { ConfigurationBanner } from '../components/shared/ConfigurationBanner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorSummary } from '../components/ui/ErrorSummary';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { FullPageLoader } from '../components/ui/Spinner';
import { toast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { fetchActiveDepartments } from '../lib/api';
import { getFriendlyErrorMessage, INVALID_CREDENTIALS_MESSAGE } from '../lib/errors';
import type { Department } from '../types/database';

interface LocationState {
  from?: string;
}

interface FieldErrors {
  departmentId?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function DepartmentLoginPage() {
  const { session, profile, loading, signIn, signUpDepartment, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);

  const [departmentId, setDepartmentId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [wrongPortalLink, setWrongPortalLink] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingDepartments(true);
    fetchActiveDepartments()
      .then((list) => {
        if (active) setDepartments(list);
      })
      .catch((error) => {
        if (active) {
          toast.error(getFriendlyErrorMessage(error, 'Could not load departments list.'));
        }
      })
      .finally(() => {
        if (active) setLoadingDepartments(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const departmentOptions = useMemo(
    () => departments.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` })),
    [departments]
  );

  if (loading) {
    return <FullPageLoader message="Loading..." />;
  }

  if (session && profile) {
    return <Navigate to={profile.role === 'department' ? '/department' : '/user'} replace />;
  }

  const resetMessages = () => {
    setFieldErrors({});
    setFormError('');
    setWrongPortalLink(null);
  };

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    resetMessages();
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const errs: FieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errs.email = 'Please enter your department email address.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errs.email = 'Please enter a valid email address.';
    }
    if (!password) {
      errs.password = 'Please enter your password.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const { profile: userProfile } = await signIn(email, password);

      if (userProfile.role !== 'department') {
        await signOut().catch(() => undefined);
        setFormError('This is a user account. Please use User Login.');
        setWrongPortalLink('/login/user');
        return;
      }

      toast.success(`Welcome, ${userProfile.department?.name ?? userProfile.full_name}!`);
      const requested = state?.from;
      const destination =
        requested && (requested === '/department' || requested.startsWith('/department/'))
          ? requested
          : '/department';
      navigate(destination, { replace: true });
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, INVALID_CREDENTIALS_MESSAGE);
      setFormError(msg.includes('Confirm email') ? msg : INVALID_CREDENTIALS_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const errs: FieldErrors = {};
    if (!departmentId) {
      errs.departmentId = 'Please select your department.';
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errs.email = 'Please enter your department email address.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errs.email = 'Please enter a valid email address.';
    }
    if (password.length < 8) {
      errs.password = 'Password must be at least 8 characters long.';
    }
    if (!confirmPassword) {
      errs.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpDepartment({
        departmentId,
        email,
        password,
      });

      if (!result.needsConfirmation) {
        toast.success('Department account created! Welcome!');
        navigate('/department', { replace: true });
      } else {
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        toast.info('Account created. Turn off "Confirm email" in Supabase for instant sign-in.');
      }
    } catch (error) {
      setFormError(
        getFriendlyErrorMessage(error, 'Could not create department account. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const summaryErrors = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors).filter((v): v is string => Boolean(v)),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-cream-100">
      <ConfigurationBanner />

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 lg:py-12">
        <div className="w-full max-w-md">
          <Link
            to="/"
            className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to home
          </Link>

          <Card padding="lg">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Building2 className="h-8 w-8" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Department Login</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Sign in or create a department admin account for your KSRCE department.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Department log in or sign up"
              className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign up
              </button>
            </div>

            {summaryErrors.length > 0 && (
              <div className="mb-5 space-y-3">
                <ErrorSummary errors={summaryErrors} />
                {wrongPortalLink && (
                  <Link to={wrongPortalLink} className="block">
                    <Button variant="secondary" fullWidth>
                      Go to User Login
                    </Button>
                  </Link>
                )}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <Input
                  label="Department email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="dept@ksrce.ac.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={fieldErrors.email}
                  required
                />

                <Input
                  label="Password"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={fieldErrors.password}
                  required
                />

                <div className="flex items-center justify-end">
                  <Link
                    to="/forgot-password"
                    className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>

                <Button type="submit" variant="primary" fullWidth size="lg" loading={submitting}>
                  Log in
                </Button>
              </form>
            ) : (
              <form onSubmit={handleSignupSubmit} noValidate className="space-y-4">
                <Select
                  label="Department"
                  name="departmentId"
                  placeholder={
                    loadingDepartments ? 'Loading departments...' : 'Select your department...'
                  }
                  options={departmentOptions}
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  error={fieldErrors.departmentId}
                  required
                  disabled={loadingDepartments}
                />

                <Input
                  label="Department email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="cse.dept@ksrce.ac.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={fieldErrors.email}
                  required
                />

                <Input
                  label="Password"
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={fieldErrors.password}
                  required
                />

                <Input
                  label="Confirm password"
                  type="password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={fieldErrors.confirmPassword}
                  required
                />

                <Button type="submit" variant="primary" fullWidth size="lg" loading={submitting}>
                  Create account &amp; Sign in
                </Button>
              </form>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
