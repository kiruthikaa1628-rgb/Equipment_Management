import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail, Users } from 'lucide-react';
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
import {
  EMAIL_NOT_CONFIRMED_MESSAGE,
  getFriendlyErrorMessage,
  isEmailNotConfirmedError,
} from '../lib/errors';
import type { Department, UserType } from '../types/database';

interface LocationState {
  from?: string;
}

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  userType?: string;
  departmentId?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function UserAuthPage() {
  const { session, profile, loading, signIn, signUpUser, signOut, resendConfirmation } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LocationState | null) ?? null;

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);

  // Shared
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Sign-up fields
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [userType, setUserType] = useState<UserType>('student');
  const [departmentId, setDepartmentId] = useState('');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [wrongPortalLink, setWrongPortalLink] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [signupComplete, setSignupComplete] = useState(false);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDepts = async () => {
      setLoadingDepartments(true);
      try {
        const list = await fetchActiveDepartments();
        if (active) setDepartments(list);
      } catch (error) {
        if (active) {
          toast.error(getFriendlyErrorMessage(error, 'Could not load departments list.'));
        }
      } finally {
        if (active) setLoadingDepartments(false);
      }
    };
    void loadDepts();
    return () => {
      active = false;
    };
  }, []);

  // Students see only student_selectable=true; Staff see all active departments
  const departmentOptions = useMemo(() => {
    const filtered =
      userType === 'student'
        ? departments.filter((d) => d.student_selectable)
        : departments;
    return filtered.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }));
  }, [departments, userType]);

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
    setUnconfirmedEmail(null);
  };

  const switchMode = (nextMode: 'login' | 'signup') => {
    setMode(nextMode);
    setSignupComplete(false);
    setPassword('');
    setConfirmPassword('');
    resetMessages();
  };

  const handleUserTypeChange = (nextType: UserType) => {
    setUserType(nextType);
    setDepartmentId(''); // Reset dropdown when switching between Student & Staff
    setFieldErrors((prev) => ({
      ...prev,
      userType: undefined,
      departmentId: undefined,
    }));
  };

  const validateLogin = (): FieldErrors => {
    const errs: FieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errs.email = 'Please enter your email address.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errs.email = 'Please enter a valid email address.';
    }
    if (!password) {
      errs.password = 'Please enter your password.';
    }
    return errs;
  };

  const validateSignup = (): FieldErrors => {
    const errs: FieldErrors = {};
    if (fullName.trim().length < 2) {
      errs.fullName = 'Please enter your full name (at least 2 characters).';
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errs.email = 'Please enter your email address.';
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
    if (userType !== 'student' && userType !== 'staff') {
      errs.userType = 'Please choose whether you are a Student or Staff member.';
    }
    if (!departmentId) {
      errs.departmentId = 'Please select your department.';
    }
    return errs;
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const errs = validateLogin();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const { profile: userProfile } = await signIn(email, password);

      if (userProfile.role === 'department') {
        await signOut().catch(() => undefined);
        setFormError('This is a department account. Please use Department Login.');
        setWrongPortalLink('/login/department');
        return;
      }

      toast.success(`Welcome back, ${userProfile.full_name}!`);
      const requested = state?.from;
      const destination =
        requested && (requested === '/user' || requested.startsWith('/user/'))
          ? requested
          : '/user';
      navigate(destination, { replace: true });
    } catch (error) {
      if (isEmailNotConfirmedError(error)) {
        setFormError(EMAIL_NOT_CONFIRMED_MESSAGE);
        setUnconfirmedEmail(email.trim().toLowerCase());
      } else {
        setFormError(getFriendlyErrorMessage(error, 'Email or password is incorrect.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();

    const errs = validateSignup();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUpUser({
        fullName,
        email,
        password,
        userType,
        departmentId,
      });

      if (result.needsConfirmation) {
        setSignupComplete(true);
        toast.success('Account created! Please check your email to confirm.');
      } else {
        toast.success('Account created! Welcome!');
        navigate('/user', { replace: true });
      }
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error, 'Could not create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!unconfirmedEmail) return;
    setResending(true);
    try {
      await resendConfirmation(unconfirmedEmail);
      toast.success('Confirmation email sent. Please check your inbox and spam folder.');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not resend confirmation email.'));
    } finally {
      setResending(false);
    }
  };

  const summaryErrors = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors).filter((v): v is string => Boolean(v)),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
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
            {/* Heading */}
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Users className="h-8 w-8" aria-hidden="true" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">User Login</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                KSRCE students and staff requesting classroom equipment.
              </p>
            </div>

            {signupComplete ? (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-semibold text-slate-900">Confirm your email</h2>
                  <p className="text-sm text-slate-600">
                    Check your email and click the link to confirm your account before logging in.
                  </p>
                </div>
                <Button variant="primary" fullWidth onClick={() => switchMode('login')}>
                  Return to Log in
                </Button>
              </div>
            ) : (
              <>
                {/* Mode Tabs */}
                <div
                  role="tablist"
                  aria-label="Log in or sign up"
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
                          Go to Department Login
                        </Button>
                      </Link>
                    )}
                  </div>
                )}

                {unconfirmedEmail && (
                  <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
                    <p className="mb-3 text-sm text-amber-900">
                      Need a new confirmation link for <strong>{unconfirmedEmail}</strong>?
                    </p>
                    <Button
                      variant="outline"
                      fullWidth
                      loading={resending}
                      leftIcon={<Mail className="h-4 w-4" />}
                      onClick={handleResendConfirmation}
                    >
                      Resend confirmation email
                    </Button>
                  </div>
                )}

                {mode === 'login' ? (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <Input
                      label="Email address"
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="you@ksrce.ac.in"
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
                    <Input
                      label="Full name"
                      type="text"
                      name="fullName"
                      autoComplete="name"
                      placeholder="e.g. Ananya Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      error={fieldErrors.fullName}
                      required
                    />

                    <Input
                      label="Email address"
                      type="email"
                      name="email"
                      autoComplete="email"
                      placeholder="you@ksrce.ac.in"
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

                    {/* Student or Staff radio */}
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-medium text-slate-800">
                        I am a <span className="text-red-600" aria-hidden="true">*</span>
                      </legend>
                      <div className="grid grid-cols-2 gap-3">
                        <label
                          className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                            userType === 'student'
                              ? 'border-brand-700 bg-brand-50 text-brand-800'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="userType"
                            value="student"
                            checked={userType === 'student'}
                            onChange={() => handleUserTypeChange('student')}
                            className="h-4 w-4 text-brand-700 focus:ring-brand-700"
                          />
                          <span>Student</span>
                        </label>
                        <label
                          className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                            userType === 'staff'
                              ? 'border-brand-700 bg-brand-50 text-brand-800'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="userType"
                            value="staff"
                            checked={userType === 'staff'}
                            onChange={() => handleUserTypeChange('staff')}
                            className="h-4 w-4 text-brand-700 focus:ring-brand-700"
                          />
                          <span>Staff</span>
                        </label>
                      </div>
                      {fieldErrors.userType && (
                        <p role="alert" className="text-sm font-medium text-red-600">
                          {fieldErrors.userType}
                        </p>
                      )}
                    </fieldset>

                    <Select
                      label="Department"
                      name="departmentId"
                      placeholder={
                        loadingDepartments
                          ? 'Loading departments...'
                          : 'Select your department...'
                      }
                      options={departmentOptions}
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      error={fieldErrors.departmentId}
                      required
                      disabled={loadingDepartments}
                      hint={
                        userType === 'student'
                          ? 'Academic departments only.'
                          : 'Includes academic and administrative departments.'
                      }
                    />

                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Department admin accounts are created separately by the college administrator.
                    </p>

                    <Button type="submit" variant="primary" fullWidth size="lg" loading={submitting}>
                      Create account
                    </Button>
                  </form>
                )}
              </>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
