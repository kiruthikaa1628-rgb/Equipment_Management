import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { ConfigurationBanner } from '../components/shared/ConfigurationBanner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorSummary } from '../components/ui/ErrorSummary';
import { Input } from '../components/ui/Input';
import { FullPageLoader } from '../components/ui/Spinner';
import { toast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { getFriendlyErrorMessage } from '../lib/errors';

interface FieldErrors {
  password?: string;
  confirmPassword?: string;
}

export function ResetPasswordPage() {
  const { session, loading, isRecoverySession, updatePassword } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  if (loading) {
    return <FullPageLoader message="Verifying your reset link..." />;
  }

  const hasValidRecoverySession = Boolean(session && isRecoverySession);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError('');

    const errs: FieldErrors = {};
    if (password.length < 8) {
      errs.password = 'New password must be at least 8 characters long.';
    }
    if (!confirmPassword) {
      errs.confirmPassword = 'Please confirm your new password.';
    } else if (password !== confirmPassword) {
      errs.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const resolvedRole = await updatePassword(password);
      setCompleted(true);
      toast.success('Your password has been updated. Please log in with your new password.');
      const target =
        resolvedRole === 'department'
          ? '/login/department'
          : resolvedRole === 'user'
            ? '/login/user'
            : '/';
      window.setTimeout(() => {
        navigate(target, { replace: true });
      }, 1200);
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error, 'Could not update your password. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const summaryErrors = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors).filter((v): v is string => Boolean(v)),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <ConfigurationBanner />

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-md">
          <Card padding="lg">
            {completed ? (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900">Password updated</h1>
                <p className="text-sm text-slate-600">
                  Redirecting you to the login page so you can sign in with your new password.
                </p>
                <Link to="/" className="block">
                  <Button variant="primary" fullWidth>
                    Go to home
                  </Button>
                </Link>
              </div>
            ) : !hasValidRecoverySession ? (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                  <AlertCircle className="h-7 w-7" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-xl font-bold text-slate-900">Reset link unavailable</h1>
                  <p className="text-sm text-slate-600">
                    This reset link has expired or is invalid.
                  </p>
                </div>
                <Link to="/forgot-password" className="block">
                  <Button variant="primary" fullWidth>
                    Request a new reset link
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                <div className="mb-6 text-center">
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                    <Lock className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900">Set a new password</h1>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Choose a strong password of at least 8 characters.
                  </p>
                </div>

                {summaryErrors.length > 0 && (
                  <div className="mb-5">
                    <ErrorSummary errors={summaryErrors} />
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <Input
                    label="New password"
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
                    label="Confirm new password"
                    type="password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    error={fieldErrors.confirmPassword}
                    required
                  />
                  <Button type="submit" variant="primary" fullWidth size="lg" loading={submitting}>
                    Update password
                  </Button>
                </form>
              </>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
