import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';
import { ConfigurationBanner } from '../components/shared/ConfigurationBanner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorSummary } from '../components/ui/ErrorSummary';
import { Input } from '../components/ui/Input';
import { useAuth } from '../hooks/useAuth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_RESET_MESSAGE =
  'If an account exists for that email, a reset link has been sent.';

export function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEmailError('');

    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError('Please enter your email address.');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(trimmed);
    } catch {
      // Intentionally swallow auth lookup errors so we never reveal whether an email exists.
    } finally {
      setSubmitting(false);
      setSubmitted(true);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <ConfigurationBanner />

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6">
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
                {submitted ? (
                  <MailCheck className="h-8 w-8" aria-hidden="true" />
                ) : (
                  <KeyRound className="h-8 w-8" aria-hidden="true" />
                )}
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Forgot password?</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Enter your email address and we&apos;ll send you a link to reset your password.
              </p>
            </div>

            {submitted ? (
              <div className="space-y-5 text-center">
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
                >
                  {GENERIC_RESET_MESSAGE}
                </div>
                <Link to="/" className="block">
                  <Button variant="primary" fullWidth>
                    Back to home
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {emailError && <ErrorSummary errors={[emailError]} />}

                <Input
                  label="Email address"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="you@college.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={emailError}
                  required
                />

                <Button type="submit" variant="primary" fullWidth size="lg" loading={submitting}>
                  Send reset link
                </Button>
              </form>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
