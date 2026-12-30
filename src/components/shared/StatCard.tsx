import type { ReactNode } from 'react';
import { Card } from '../ui/Card';
import { Skeleton } from '../ui/Skeleton';

interface StatCardProps {
  label: string;
  count: number;
  icon: ReactNode;
  accentClass?: string;
  loading?: boolean;
}

export function StatCard({
  label,
  count,
  icon,
  accentClass = 'bg-brand-50 text-brand-700',
  loading = false,
}: StatCardProps) {
  return (
    <Card padding="md" className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        {loading ? (
          <Skeleton className="mt-2 h-8 w-14" />
        ) : (
          <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{count}</p>
        )}
      </div>
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${accentClass}`}>
        {icon}
      </div>
    </Card>
  );
}
