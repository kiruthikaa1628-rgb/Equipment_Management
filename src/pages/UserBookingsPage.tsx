import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { BookingWorkspace } from '../components/shared/BookingWorkspace';

export function UserBookingsPage() {
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get('equipment') ?? '';

  return (
    <AppShell
      title="Booking Management"
      subtitle="Request equipment by date and number of days, check 30-day availability, and manage your bookings."
    >
      <div className="mb-5">
        <Link
          to="/user"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Equipment Catalog
        </Link>
      </div>

      <BookingWorkspace preselectedEquipmentId={preselectedId} />
    </AppShell>
  );
}
