import { Link } from 'react-router-dom';
import { FileQuestion, Home } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <Card padding="lg" className="w-full max-w-md text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <FileQuestion className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="text-3xl font-bold text-slate-900">404</h1>
        <h2 className="mt-1 text-lg font-semibold text-slate-800">Page not found</h2>
        <p className="mt-2 text-sm text-slate-600">
          Sorry, we couldn&apos;t find the page you&apos;re looking for.
        </p>
        <div className="mt-6">
          <Link to="/">
            <Button variant="primary" leftIcon={<Home className="h-4 w-4" />}>
              Back to home
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
