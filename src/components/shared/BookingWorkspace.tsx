import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  cancelRequest,
  checkHasUnpaidFines,
  createRequest,
  fetchActiveEquipmentForDropdown,
  fetchAvailability,
  fetchMyBookings,
  findNextAvailableDate,
} from '../../lib/api';
import {
  addDaysToDateKey,
  formatDateIST,
  formatINR,
  getTodayDateIST,
} from '../../lib/datetime';
import { getFriendlyErrorMessage } from '../../lib/errors';
import type {
  DayAvailability,
  EquipmentWithDepartment,
  RequestWithEquipment,
} from '../../types/database';
import { Badge, FineStatusBadge, getEquipmentCategoryLabel, StatusBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ErrorSummary } from '../ui/ErrorSummary';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { ListRowsSkeleton, Skeleton } from '../ui/Skeleton';
import { Spinner } from '../ui/Spinner';
import { Textarea } from '../ui/Textarea';
import { toast } from '../ui/Toast';
import { CancelRequestModal } from './CancelRequestModal';

interface FieldErrors {
  equipmentId?: string;
  quantity?: string;
  fromDate?: string;
  days?: string;
  purpose?: string;
}

interface BookingWorkspaceProps {
  preselectedEquipmentId?: string;
  excludeDepartmentId?: string;
  onBookingChanged?: () => void;
}

export function BookingWorkspace({
  preselectedEquipmentId = '',
  excludeDepartmentId,
  onBookingChanged,
}: BookingWorkspaceProps) {
  const { user } = useAuth();
  const todayIST = useMemo(() => getTodayDateIST(), []);

  const [equipmentList, setEquipmentList] = useState<EquipmentWithDepartment[]>([]);
  const [loadingEquipment, setLoadingEquipment] = useState(true);
  const [hasUnpaidFines, setHasUnpaidFines] = useState(false);

  // Form state
  const [equipmentId, setEquipmentId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [fromDate, setFromDate] = useState(todayIST);
  const [days, setDays] = useState('1');
  const [purpose, setPurpose] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 30-day availability panel state
  const [availability, setAvailability] = useState<DayAvailability[]>([]);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [availError, setAvailError] = useState('');
  const [findingNext, setFindingNext] = useState(false);

  // My bookings state
  const [bookings, setBookings] = useState<RequestWithEquipment[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [bookingToCancel, setBookingToCancel] = useState<RequestWithEquipment | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadInitialData = useCallback(async () => {
    if (!user?.id) return;
    setLoadingEquipment(true);
    setLoadingBookings(true);

    const [eqRes, fineRes, bkRes] = await Promise.allSettled([
      fetchActiveEquipmentForDropdown(excludeDepartmentId),
      checkHasUnpaidFines(user.id),
      fetchMyBookings(user.id),
    ]);

    if (eqRes.status === 'fulfilled') {
      setEquipmentList(eqRes.value);
      if (preselectedEquipmentId && eqRes.value.some((i) => i.id === preselectedEquipmentId)) {
        setEquipmentId(preselectedEquipmentId);
      }
    } else {
      toast.error(getFriendlyErrorMessage(eqRes.reason, 'Could not load active equipment.'));
    }
    setLoadingEquipment(false);

    if (fineRes.status === 'fulfilled') {
      setHasUnpaidFines(fineRes.value);
    }

    if (bkRes.status === 'fulfilled') {
      setBookings(bkRes.value);
    } else {
      toast.error(getFriendlyErrorMessage(bkRes.reason, 'Could not load your bookings.'));
    }
    setLoadingBookings(false);
  }, [user?.id, excludeDepartmentId, preselectedEquipmentId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const selectedEquipment = useMemo(
    () => equipmentList.find((item) => item.id === equipmentId) ?? null,
    [equipmentList, equipmentId]
  );

  const daysNum = Number(days);
  const qtyNum = Number(quantity);
  const dueDate = useMemo(() => {
    if (!fromDate || !Number.isInteger(daysNum) || daysNum < 1 || daysNum > 30) return '';
    return addDaysToDateKey(fromDate, daysNum);
  }, [fromDate, daysNum]);

  // Load 30-day availability whenever equipment changes
  const refreshAvailability = useCallback(async () => {
    if (!equipmentId) {
      setAvailability([]);
      setAvailError('');
      return;
    }
    setLoadingAvail(true);
    setAvailError('');
    try {
      const end30 = addDaysToDateKey(todayIST, 29);
      const rows = await fetchAvailability(equipmentId, todayIST, end30);
      setAvailability(rows);
    } catch (error) {
      setAvailability([]);
      setAvailError(getFriendlyErrorMessage(error, 'Could not load 30-day availability.'));
    } finally {
      setLoadingAvail(false);
    }
  }, [equipmentId, todayIST]);

  useEffect(() => {
    void refreshAvailability();
  }, [refreshAvailability]);

  // Compute min free units across the chosen [fromDate, dueDate) window from the 30-day table
  const availableForWindow = useMemo(() => {
    if (!selectedEquipment || !fromDate || !dueDate || availability.length === 0) return null;
    const windowDays = availability.filter((d) => d.day >= fromDate && d.day < dueDate);
    if (windowDays.length < daysNum) return null;
    return Math.min(...windowDays.map((d) => d.free));
  }, [selectedEquipment, fromDate, dueDate, daysNum, availability]);

  const equipmentOptions = useMemo(
    () =>
      equipmentList.map((item) => ({
        value: item.id,
        label: `${item.name} (${item.code}) — ${item.department?.name ?? 'Dept'} • ${item.total_quantity} unit(s) • ${getEquipmentCategoryLabel(item.category)}`,
      })),
    [equipmentList]
  );

  const handleFindNextAvailable = async () => {
    if (!equipmentId) return;
    const safeQty = Number.isInteger(qtyNum) && qtyNum >= 1 ? qtyNum : 1;
    const safeDays = Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 30 ? daysNum : 1;
    setFindingNext(true);
    try {
      const nextDate = await findNextAvailableDate(equipmentId, safeQty, safeDays, todayIST);
      if (nextDate) {
        setFromDate(nextDate);
        toast.success(`Next available start date set to ${formatDateIST(nextDate)}.`);
      } else {
        toast.info('No matching window found in the next 365 days.');
      }
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not find next available date.'));
    } finally {
      setFindingNext(false);
    }
  };

  const validate = (): FieldErrors => {
    const errs: FieldErrors = {};

    if (!equipmentId || !selectedEquipment) {
      errs.equipmentId = 'Please select an equipment item.';
    }
    if (!quantity || !Number.isInteger(qtyNum) || qtyNum < 1) {
      errs.quantity = 'Quantity must be a whole number of at least 1.';
    } else if (selectedEquipment && qtyNum > selectedEquipment.total_quantity) {
      errs.quantity = `Quantity cannot exceed ${selectedEquipment.total_quantity} total unit(s).`;
    }
    if (!fromDate) {
      errs.fromDate = 'Please select a start date.';
    } else if (fromDate < todayIST) {
      errs.fromDate = 'Start date cannot be in the past.';
    }
    if (!days || !Number.isInteger(daysNum) || daysNum < 1 || daysNum > 7) {
      errs.days = 'Number of days must be between 1 and 7 (maximum 7 days per booking).';
    }
    const trimmedPurpose = purpose.trim();
    if (!trimmedPurpose) {
      errs.purpose = 'Please enter a purpose for your booking.';
    } else if (trimmedPurpose.length < 3) {
      errs.purpose = 'Purpose must be at least 3 characters long.';
    } else if (trimmedPurpose.length > 300) {
      errs.purpose = 'Purpose must be 300 characters or fewer.';
    }

    return errs;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError('');

    if (hasUnpaidFines) {
      setFormError('You have unpaid fines. New requests are blocked until they are paid or waived.');
      return;
    }

    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      await createRequest({
        equipmentId,
        quantity: qtyNum,
        fromDate,
        days: daysNum,
        purpose: purpose.trim(),
      });

      const deptName = selectedEquipment?.department?.name ?? 'the department';
      toast.success(`Request sent to ${deptName}. You can track it below.`);
      setPurpose('');
      await Promise.all([
        refreshAvailability(),
        user?.id ? fetchMyBookings(user.id).then(setBookings) : Promise.resolve(),
      ]);
      onBookingChanged?.();
    } catch (error) {
      setFormError(getFriendlyErrorMessage(error, 'Could not submit your request.'));
      void refreshAvailability();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancel = async (requestId: string) => {
    setCancellingId(requestId);
    try {
      await cancelRequest(requestId);
      setBookings((prev) =>
        prev.map((b) => (b.id === requestId ? { ...b, status: 'cancelled' } : b))
      );
      setBookingToCancel(null);
      toast.success('Booking cancelled and units released.');
      void refreshAvailability();
      onBookingChanged?.();
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not cancel this booking.'));
    } finally {
      setCancellingId(null);
    }
  };

  const summaryErrors = [
    ...(formError ? [formError] : []),
    ...Object.values(fieldErrors).filter((v): v is string => Boolean(v)),
  ];

  const submitLabel = selectedEquipment?.department?.name
    ? `Send request to ${selectedEquipment.department.name}`
    : 'Send request';

  return (
    <div className="space-y-8">
      {hasUnpaidFines && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              You have unpaid fines. New requests are blocked until they are paid or waived.
            </p>
            <p className="mt-0.5 text-xs text-red-800">
              Pay the fine at the department office; the department will mark it paid.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Request Form */}
        <div className="lg:col-span-7">
          <Card padding="lg">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Request Equipment</h2>

            {loadingEquipment ? (
              <div className="space-y-4">
                <Skeleton className="h-11 w-full" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
                <Skeleton className="h-28 w-full" />
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {summaryErrors.length > 0 && <ErrorSummary errors={summaryErrors} />}

                <Select
                  label="Equipment"
                  name="equipmentId"
                  placeholder="Select equipment item..."
                  options={equipmentOptions}
                  value={equipmentId}
                  onChange={(e) => setEquipmentId(e.target.value)}
                  error={fieldErrors.equipmentId}
                  required
                  disabled={hasUnpaidFines || equipmentOptions.length === 0}
                  hint={
                    selectedEquipment
                      ? `Owning department: ${selectedEquipment.department?.name ?? 'Department'} • Total: ${selectedEquipment.total_quantity} unit(s)`
                      : undefined
                  }
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Quantity"
                    type="number"
                    name="quantity"
                    min={1}
                    max={selectedEquipment?.total_quantity ?? undefined}
                    step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    error={fieldErrors.quantity}
                    disabled={hasUnpaidFines}
                    required
                    hint={
                      selectedEquipment
                        ? `1 to ${selectedEquipment.total_quantity} unit(s)`
                        : 'Minimum 1'
                    }
                  />

                  <Input
                    label="Start date (issue date, IST)"
                    type="date"
                    name="fromDate"
                    min={todayIST}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    error={fieldErrors.fromDate}
                    disabled={hasUnpaidFines}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="Number of days"
                    type="number"
                    name="days"
                    min={1}
                    max={7}
                    step={1}
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    error={fieldErrors.days}
                    disabled={hasUnpaidFines}
                    required
                    hint="1 to 7 days maximum per booking"
                  />

                  <Input
                    label="Return by (due date)"
                    type="text"
                    readOnly
                    value={dueDate ? formatDateIST(dueDate) : '—'}
                    hint="Item is free again starting on the due date."
                    className="bg-slate-50 font-medium text-slate-700"
                  />
                </div>

                {availableForWindow !== null && selectedEquipment && (
                  <div
                    role="status"
                    className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-sm font-medium ${
                      availableForWindow >= Math.max(1, qtyNum || 1)
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>
                      Available for your request:{' '}
                      <strong>
                        {availableForWindow} of {selectedEquipment.total_quantity}
                      </strong>{' '}
                      unit(s) free from {formatDateIST(fromDate)} to {formatDateIST(dueDate)}
                    </span>
                  </div>
                )}

                <Textarea
                  label="Purpose"
                  name="purpose"
                  placeholder="Briefly explain why you need this equipment (e.g. Final year project demo)."
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  maxLength={300}
                  currentLength={purpose.length}
                  error={fieldErrors.purpose}
                  disabled={hasUnpaidFines}
                  required
                  hint="Enter between 3 and 300 characters."
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={submitting}
                  disabled={hasUnpaidFines || equipmentOptions.length === 0}
                >
                  {submitLabel}
                </Button>
              </form>
            )}
          </Card>
        </div>

        {/* Right Column: 30-Day Availability Panel */}
        <div className="lg:col-span-5">
          <Card padding="md" className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <CalendarClock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  30-Day Availability (IST)
                </h2>
                <p className="text-xs text-slate-500">
                  Total, reserved, and free units per day
                </p>
              </div>
            </div>

            {selectedEquipment && (
              <Button
                variant="secondary"
                size="sm"
                fullWidth
                loading={findingNext}
                leftIcon={<Sparkles className="h-4 w-4" />}
                onClick={handleFindNextAvailable}
              >
                Next available date for {Number.isInteger(qtyNum) && qtyNum >= 1 ? qtyNum : 1} unit(s) for{' '}
                {Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 30 ? daysNum : 1} day(s)
              </Button>
            )}

            {!equipmentId ? (
              <p className="text-sm text-slate-600">
                Select an equipment item on the left to inspect its 30-day availability.
              </p>
            ) : loadingAvail ? (
              <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
                <Spinner size="sm" className="text-brand-700" />
                <span>Loading availability...</span>
              </div>
            ) : availError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {availError}
              </p>
            ) : (
              <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-3 py-2.5">Date</th>
                      <th scope="col" className="px-2 py-2.5 text-right">Total</th>
                      <th scope="col" className="px-2 py-2.5 text-right">Reserved</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Free</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {availability.map((row) => {
                      const inSelectedWindow =
                        Boolean(fromDate && dueDate) && row.day >= fromDate && row.day < dueDate;
                      return (
                        <tr
                          key={row.day}
                          className={inSelectedWindow ? 'bg-brand-50/70' : 'hover:bg-slate-50'}
                        >
                          <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800">
                            {formatDateIST(row.day)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right text-slate-600">
                            {row.total}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2 text-right text-amber-700">
                            {row.reserved}
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2 text-right font-semibold ${
                              row.free > 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {row.free}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Lower Section: My Bookings */}
      <section aria-labelledby="my-bookings-heading" className="space-y-4">
        <div>
          <h2 id="my-bookings-heading" className="text-xl font-bold text-slate-900">
            My bookings
          </h2>
          <p className="text-sm text-slate-600">
            View booking status, due dates, rejection reasons, and any applicable fines.
          </p>
        </div>

        {loadingBookings ? (
          <ListRowsSkeleton rows={3} />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={<CalendarX2 className="h-6 w-6" />}
            title="No bookings yet"
            description="Submit a request above to book equipment from any department."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <Card padding="none" className="hidden overflow-hidden lg:block">
              <div className="table-scroll">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-5 py-3.5">Item</th>
                      <th scope="col" className="px-4 py-3.5">Owning Department</th>
                      <th scope="col" className="px-4 py-3.5">Qty</th>
                      <th scope="col" className="px-4 py-3.5">Start – Due Date</th>
                      <th scope="col" className="px-4 py-3.5">Status</th>
                      <th scope="col" className="px-4 py-3.5">Fine</th>
                      <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {bookings.map((b) => {
                      const isOverdue = b.status === 'issued' && b.due_date < todayIST;
                      const canCancel = b.status === 'pending' || b.status === 'approved';
                      return (
                        <tr key={b.id} className="align-top hover:bg-slate-50/60">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-900">
                              {b.equipment?.name ?? 'Item'}
                            </p>
                            <p className="font-mono text-xs text-slate-500">{b.equipment?.code}</p>
                            {b.status === 'rejected' && b.rejection_reason && (
                              <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                                <span className="font-semibold">Reason:</span> {b.rejection_reason}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 text-slate-700">
                            {b.equipment?.department?.name ?? '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 font-semibold text-slate-900">
                            {b.quantity}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                            <p>{formatDateIST(b.from_date)}</p>
                            <p className="text-xs text-slate-500">
                              Due: {formatDateIST(b.due_date)} ({b.days}d)
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={b.status} />
                              {isOverdue && <Badge variant="red">Overdue</Badge>}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            {b.fine_status !== 'none' ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-slate-900">
                                    {formatINR(b.fine_total)}
                                  </span>
                                  <FineStatusBadge status={b.fine_status} />
                                </div>
                                {b.fine_status === 'unpaid' && (
                                  <p className="max-w-[200px] text-xs text-red-700">
                                    Pay the fine at the department office; the department will mark it paid.
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-right">
                            {canCancel ? (
                              <Button
                                variant="outline"
                                size="sm"
                                loading={cancellingId === b.id}
                                leftIcon={<XCircle className="h-4 w-4 text-red-600" />}
                                onClick={() => setBookingToCancel(b)}
                                className="text-red-700 hover:border-red-300 hover:bg-red-50"
                              >
                                Cancel
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Mobile Cards */}
            <div className="space-y-3 lg:hidden">
              {bookings.map((b) => {
                const isOverdue = b.status === 'issued' && b.due_date < todayIST;
                const canCancel = b.status === 'pending' || b.status === 'approved';
                return (
                  <Card key={b.id} padding="sm" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{b.equipment?.name ?? 'Item'}</p>
                        <p className="text-xs text-slate-600">
                          <span className="font-mono">{b.equipment?.code}</span> •{' '}
                          {b.equipment?.department?.name}
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        <StatusBadge status={b.status} />
                        {isOverdue && <Badge variant="red">Overdue</Badge>}
                      </div>
                    </div>

                    <div className="space-y-1 text-sm text-slate-700">
                      <p>
                        <span className="font-medium text-slate-900">Quantity:</span> {b.quantity} unit(s)
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Start:</span>{' '}
                        {formatDateIST(b.from_date)}
                      </p>
                      <p>
                        <span className="font-medium text-slate-900">Due:</span>{' '}
                        {formatDateIST(b.due_date)} ({b.days} day{b.days === 1 ? '' : 's'})
                      </p>
                      <p className="break-words">
                        <span className="font-medium text-slate-900">Purpose:</span> {b.purpose}
                      </p>
                    </div>

                    {b.status === 'rejected' && b.rejection_reason && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                        <span className="font-semibold">Rejection reason:</span> {b.rejection_reason}
                      </div>
                    )}

                    {b.fine_status !== 'none' && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            Fine: {formatINR(b.fine_total)}
                          </span>
                          <FineStatusBadge status={b.fine_status} />
                        </div>
                        {b.fine_status === 'unpaid' && (
                          <p className="text-red-700">
                            Pay the fine at the department office; the department will mark it paid.
                          </p>
                        )}
                      </div>
                    )}

                    {canCancel && (
                      <Button
                        variant="outline"
                        fullWidth
                        loading={cancellingId === b.id}
                        leftIcon={<CalendarCheck className="h-4 w-4 text-red-600" />}
                        onClick={() => setBookingToCancel(b)}
                        className="text-red-700 hover:border-red-300 hover:bg-red-50"
                      >
                        Cancel Booking
                      </Button>
                    )}
                  </Card>
                );
              })}
            </div>
          </>
        )}
      </section>

      <CancelRequestModal
        request={bookingToCancel}
        loading={Boolean(cancellingId)}
        onClose={() => setBookingToCancel(null)}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
