import { AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';

export function ConfigurationBanner() {
  if (isSupabaseConfigured) return null;

  return (
    <div
      role="alert"
      className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <div className="mx-auto flex max-w-4xl items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <p>
          <strong>Supabase is not configured yet.</strong> Copy{' '}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold">.env.example</code>{' '}
          to{' '}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold">.env.local</code>,
          add your <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold">VITE_SUPABASE_URL</code>{' '}
          and <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold">VITE_SUPABASE_ANON_KEY</code>,
          then restart the dev server.
        </p>
      </div>
    </div>
  );
}
