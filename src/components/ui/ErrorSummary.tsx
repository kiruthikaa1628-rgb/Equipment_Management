import { AlertCircle } from 'lucide-react';

interface ErrorSummaryProps {
  errors: string[];
  title?: string;
}

export function ErrorSummary({ errors, title = 'Please fix the following before continuing:' }: ErrorSummaryProps) {
  const uniqueErrors = Array.from(new Set(errors.filter(Boolean)));
  if (uniqueErrors.length === 0) return null;

  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">{title}</p>
          {uniqueErrors.length === 1 ? (
            <p>{uniqueErrors[0]}</p>
          ) : (
            <ul className="list-disc space-y-0.5 pl-4">
              {uniqueErrors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
