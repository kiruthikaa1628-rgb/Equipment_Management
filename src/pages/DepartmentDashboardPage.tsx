import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Inbox,
  IndianRupee,
  Package,
  PackageCheck,
  Plus,
  Power,
  RotateCcw,
  X,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { EquipmentFormModal } from '../components/department/EquipmentFormModal';
import { FineActionModal } from '../components/department/FineActionModal';
import { RejectRequestModal } from '../components/department/RejectRequestModal';
import { ReturnModal } from '../components/department/ReturnModal';
import { BookingWorkspace } from '../components/shared/BookingWorkspace';
import { Pagination } from '../components/shared/Pagination';
import { StatCard } from '../components/shared/StatCard';
import {
  Badge,
  ConditionBadge,
  EQUIPMENT_CATEGORIES,
  EquipmentCategoryBadge,
  FineStatusBadge,
  StatusBadge,
} from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { ListRowsSkeleton } from '../components/ui/Skeleton';
import { Spinner } from '../components/ui/Spinner';
import { toast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import {
  addEquipment,
  approveRequest,
  fetchAllDepartmentEquipment,
  fetchAvailability,
  fetchDepartmentInventory,
  fetchDepartmentRequests,
  issueRequest,
  markFinePaid,
  rejectRequest,
  returnRequest,
  setEquipmentActive,
  updateEquipment,
  waiveFine,
} from '../lib/api';
import {
  addDaysToDateKey,
  diffDaysDateKey,
  formatDateIST,
  formatDateTimeIST,
  formatINR,
  getTodayDateIST,
} from '../lib/datetime';
import { getFriendlyErrorMessage } from '../lib/errors';
import type {
  DayAvailability,
  Equipment,
  EquipmentCategory,
  EquipmentPayload,
  EquipmentWithStatus,
  RequestWithDetails,
  ReturnCondition,
} from '../types/database';

type DeptTab = 'requests' | 'issue_returns' | 'fines' | 'inventory' | 'other_depts' | 'availability';

const INVENTORY_PAGE_SIZE = 10;

function getRequesterTypeLabel(req: RequestWithDetails): string {
  const r = req.requester;
  if (!r) return 'User';
  if (r.role === 'department') return 'Department';
  if (r.user_type === 'staff') return 'Staff';
  return 'Student';
}

export function DepartmentDashboardPage() {
  const { profile } = useAuth();
  const departmentId = profile?.department_id ?? '';
  const departmentName = profile?.department?.name ?? profile?.full_name ?? 'Department';
  const departmentCode = profile?.department?.code ?? '';
  const todayIST = useMemo(() => getTodayDateIST(), []);

  const [activeTab, setActiveTab] = useState<DeptTab>('requests');

  // Core data
  const [allRequests, setAllRequests] = useState<RequestWithDetails[]>([]);
  const [allEquipment, setAllEquipment] = useState<Equipment[]>([]);
  const [loadingCore, setLoadingCore] = useState(true);

  // Inventory (server-paginated)
  const [inventoryItems, setInventoryItems] = useState<EquipmentWithStatus[]>([]);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [invSearch, setInvSearch] = useState('');
  const debouncedInvSearch = useDebounce(invSearch, 300);
  const [invCategory, setInvCategory] = useState<EquipmentCategory | ''>('');
  const [loadingInventory, setLoadingInventory] = useState(true);

  // Availability 30-day calendar state
  const [availEquipId, setAvailEquipId] = useState('');
  const [availRows, setAvailRows] = useState<DayAvailability[]>([]);
  const [loadingAvail, setLoadingAvail] = useState(false);

  // Modals & busy states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<RequestWithDetails | null>(null);
  const [returnTarget, setReturnTarget] = useState<RequestWithDetails | null>(null);
  const [fineTarget, setFineTarget] = useState<RequestWithDetails | null>(null);
  const [fineMode, setFineMode] = useState<'paid' | 'waive' | null>(null);
  const [equipmentModalOpen, setEquipmentModalOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(null);

  const loadCoreData = useCallback(async () => {
    if (!departmentId) return;
    setLoadingCore(true);
    const [reqRes, eqRes] = await Promise.allSettled([
      fetchDepartmentRequests(),
      fetchAllDepartmentEquipment(departmentId),
    ]);

    if (reqRes.status === 'fulfilled') {
      setAllRequests(reqRes.value);
    } else {
      toast.error(getFriendlyErrorMessage(reqRes.reason, 'Could not load department requests.'));
    }

    if (eqRes.status === 'fulfilled') {
      setAllEquipment(eqRes.value);
      if (!availEquipId && eqRes.value.length > 0) {
        setAvailEquipId(eqRes.value[0].id);
      }
    } else {
      toast.error(getFriendlyErrorMessage(eqRes.reason, 'Could not load department equipment.'));
    }
    setLoadingCore(false);
  }, [departmentId, availEquipId]);

  const loadInventory = useCallback(async () => {
    if (!departmentId) return;
    setLoadingInventory(true);
    try {
      const res = await fetchDepartmentInventory({
        departmentId,
        search: debouncedInvSearch,
        category: invCategory,
        page: inventoryPage,
        pageSize: INVENTORY_PAGE_SIZE,
      });
      setInventoryItems(res.items);
      setInventoryTotal(res.totalCount);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not load inventory.'));
    } finally {
      setLoadingInventory(false);
    }
  }, [departmentId, debouncedInvSearch, invCategory, inventoryPage]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    setInventoryPage(1);
  }, [debouncedInvSearch, invCategory]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  // Load 30-day calendar for selected department equipment
  useEffect(() => {
    if (activeTab !== 'availability' || !availEquipId) return;
    let active = true;
    setLoadingAvail(true);
    const end30 = addDaysToDateKey(todayIST, 29);
    fetchAvailability(availEquipId, todayIST, end30)
      .then((rows) => {
        if (active) setAvailRows(rows);
      })
      .catch((error) => {
        if (active) toast.error(getFriendlyErrorMessage(error, 'Could not load availability.'));
      })
      .finally(() => {
        if (active) setLoadingAvail(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, availEquipId, todayIST]);

  // Requests for equipment OWNED by this department
  const ownedRequests = useMemo(
    () => allRequests.filter((r) => r.equipment?.department_id === departmentId),
    [allRequests, departmentId]
  );

  const pendingIncoming = useMemo(
    () => ownedRequests.filter((r) => r.status === 'pending'),
    [ownedRequests]
  );

  const approvedBookings = useMemo(
    () => ownedRequests.filter((r) => r.status === 'approved'),
    [ownedRequests]
  );

  const issuedBookings = useMemo(
    () => ownedRequests.filter((r) => r.status === 'issued'),
    [ownedRequests]
  );

  const fineRecords = useMemo(
    () => ownedRequests.filter((r) => r.fine_status !== 'none'),
    [ownedRequests]
  );

  // Top summary card metrics
  const stats = useMemo(() => {
    const waiting = pendingIncoming.length;
    const readyToIssue = approvedBookings.filter((r) => r.from_date <= todayIST).length;
    const issuedOut = issuedBookings.length;
    const overdue = issuedBookings.filter((r) => r.due_date < todayIST).length;
    const unpaidFines = fineRecords.filter((r) => r.fine_status === 'unpaid');
    const unpaidAmount = unpaidFines.reduce((sum, r) => sum + Number(r.fine_total || 0), 0);
    return {
      waiting,
      readyToIssue,
      issuedOut,
      overdue,
      unpaidCount: unpaidFines.length,
      unpaidAmount,
    };
  }, [pendingIncoming, approvedBookings, issuedBookings, fineRecords, todayIST]);

  // Compute free units in the requested window for each pending incoming request (excluding itself)
  const freeUnitsByRequestId = useMemo(() => {
    const map = new Map<string, number>();
    for (const req of pendingIncoming) {
      const total = req.equipment?.total_quantity ?? 0;
      let maxReserved = 0;
      for (let d = 0; d < req.days; d++) {
        const day = addDaysToDateKey(req.from_date, d);
        let daySum = 0;
        for (const other of ownedRequests) {
          if (other.id === req.id || other.equipment_id !== req.equipment_id) continue;
          if (!['pending', 'approved', 'issued'].includes(other.status)) continue;
          const endDate =
            other.status === 'issued'
              ? other.due_date > addDaysToDateKey(todayIST, 1)
                ? other.due_date
                : addDaysToDateKey(todayIST, 1)
              : other.due_date;
          if (day >= other.from_date && day < endDate) {
            daySum += other.quantity;
          }
        }
        if (daySum > maxReserved) maxReserved = daySum;
      }
      map.set(req.id, Math.max(total - maxReserved, 0));
    }
    return map;
  }, [pendingIncoming, ownedRequests, todayIST]);

  const handleApprove = async (req: RequestWithDetails) => {
    const confirmed = window.confirm(
      `Approve ${req.requester?.full_name ?? 'this requester'}'s booking for ${req.quantity} unit(s) of ${req.equipment?.name ?? 'item'}?`
    );
    if (!confirmed) return;

    setBusyId(req.id);
    try {
      await approveRequest(req.id);
      toast.success('Request approved. Units are reserved.');
      await Promise.all([loadCoreData(), loadInventory()]);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not approve request.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (requestId: string, reason: string) => {
    setBusyId(requestId);
    try {
      await rejectRequest(requestId, reason);
      setRejectTarget(null);
      toast.success('Request rejected and units released.');
      await Promise.all([loadCoreData(), loadInventory()]);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not reject request.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleIssue = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await issueRequest(requestId);
      toast.success('Equipment marked as issued.');
      await Promise.all([loadCoreData(), loadInventory()]);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not issue equipment.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReturn = async (
    requestId: string,
    condition: ReturnCondition,
    damageFine: number,
    note: string
  ) => {
    setBusyId(requestId);
    try {
      const updated = await returnRequest(requestId, condition, damageFine, note);
      setReturnTarget(null);
      toast.success(
        updated.fine_total > 0
          ? `Return recorded with a fine of ${formatINR(updated.fine_total)}.`
          : 'Return recorded in good condition.'
      );
      await Promise.all([loadCoreData(), loadInventory()]);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not record return.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (requestId: string, reference: string) => {
    setBusyId(requestId);
    try {
      await markFinePaid(requestId, reference);
      setFineTarget(null);
      setFineMode(null);
      toast.success('Fine marked as paid.');
      await loadCoreData();
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not mark fine as paid.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleWaive = async (requestId: string, reason: string) => {
    setBusyId(requestId);
    try {
      await waiveFine(requestId, reason);
      setFineTarget(null);
      setFineMode(null);
      toast.success('Fine waived.');
      await loadCoreData();
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not waive fine.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEquipment = async (payload: EquipmentPayload, existingId?: string) => {
    if (existingId) {
      const updated = await updateEquipment(existingId, payload);
      toast.success(`${updated.name} (${updated.code}) updated.`);
    } else {
      const created = await addEquipment(payload);
      toast.success(`${created.name} (${created.code}) added.`);
    }
    await Promise.all([loadCoreData(), loadInventory()]);
  };

  const handleToggleEquipmentActive = async (item: EquipmentWithStatus) => {
    setBusyId(item.id);
    try {
      const updated = await setEquipmentActive(item.id, !item.is_active);
      toast.success(
        updated.is_active
          ? `${updated.name} (${updated.code}) reactivated.`
          : `${updated.name} (${updated.code}) deactivated.`
      );
      await Promise.all([loadCoreData(), loadInventory()]);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, 'Could not update equipment status.'));
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { id: DeptTab; label: string; badge?: number; icon: React.ReactNode }[] = [
    { id: 'requests', label: 'Requests', badge: stats.waiting, icon: <Inbox className="h-4 w-4" /> },
    {
      id: 'issue_returns',
      label: 'Issue & Returns',
      badge: stats.readyToIssue + stats.issuedOut,
      icon: <PackageCheck className="h-4 w-4" />,
    },
    {
      id: 'fines',
      label: 'Fines',
      badge: stats.unpaidCount,
      icon: <IndianRupee className="h-4 w-4" />,
    },
    { id: 'inventory', label: 'Inventory', icon: <Package className="h-4 w-4" /> },
    {
      id: 'other_depts',
      label: 'Request From Other Departments',
      icon: <ArrowRightLeft className="h-4 w-4" />,
    },
    { id: 'availability', label: 'Availability', icon: <CalendarClock className="h-4 w-4" /> },
  ];

  const invCategoryOptions = useMemo(
    () => [{ value: '', label: 'All categories' }, ...EQUIPMENT_CATEGORIES],
    []
  );

  const availItemOptions = useMemo(
    () =>
      allEquipment.map((item) => ({
        value: item.id,
        label: `${item.name} (${item.code}) — ${item.total_quantity} unit(s)`,
      })),
    [allEquipment]
  );

  return (
    <AppShell
      title={`${departmentName}${departmentCode ? ` (${departmentCode})` : ''}`}
      subtitle="Admin Dashboard"
      headerAction={
        <Button
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => {
            setEditingEquipment(null);
            setEquipmentModalOpen(true);
          }}
        >
          Add equipment
        </Button>
      }
    >
      {/* 5 Summary Cards */}
      <section
        aria-label="Department summary"
        className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <StatCard
          label="Waiting for decision"
          count={stats.waiting}
          icon={<Clock className="h-6 w-6" />}
          accentClass="bg-amber-50 text-amber-700"
          loading={loadingCore}
        />
        <StatCard
          label="Ready to issue"
          count={stats.readyToIssue}
          icon={<CheckCircle2 className="h-6 w-6" />}
          accentClass="bg-emerald-50 text-emerald-700"
          loading={loadingCore}
        />
        <StatCard
          label="Issued and out"
          count={stats.issuedOut}
          icon={<PackageCheck className="h-6 w-6" />}
          accentClass="bg-indigo-50 text-indigo-700"
          loading={loadingCore}
        />
        <StatCard
          label="Overdue"
          count={stats.overdue}
          icon={<AlertTriangle className="h-6 w-6" />}
          accentClass="bg-red-50 text-red-700"
          loading={loadingCore}
        />
        <Card padding="md" className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-600">Unpaid fines</p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {loadingCore ? '—' : formatINR(stats.unpaidAmount)}
            </p>
            <p className="text-xs text-slate-500">
              {stats.unpaidCount} record{stats.unpaidCount === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
            <IndianRupee className="h-6 w-6" />
          </div>
        </Card>
      </section>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Department admin sections"
        className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-brand-700 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && tab.badge > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                    isActive ? 'bg-white text-brand-800' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: REQUESTS (Incoming Pending) */}
      {activeTab === 'requests' && (
        <section role="tabpanel" aria-label="Incoming Requests">
          {loadingCore ? (
            <ListRowsSkeleton rows={3} />
          ) : pendingIncoming.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="No pending requests"
              description="Incoming requests for your department's equipment will appear here."
            />
          ) : (
            <>
              <Card padding="none" className="hidden overflow-hidden lg:block">
                <div className="table-scroll">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th scope="col" className="px-5 py-3.5">Requester</th>
                        <th scope="col" className="px-4 py-3.5">Item</th>
                        <th scope="col" className="px-4 py-3.5">Window</th>
                        <th scope="col" className="px-4 py-3.5">Qty / Free</th>
                        <th scope="col" className="px-4 py-3.5">Purpose</th>
                        <th scope="col" className="px-4 py-3.5">Submitted</th>
                        <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {pendingIncoming.map((req) => {
                        const freeUnits = freeUnitsByRequestId.get(req.id) ?? 0;
                        return (
                          <tr key={req.id} className="align-top hover:bg-slate-50/60">
                            <td className="px-5 py-4">
                              <p className="font-semibold text-slate-900">
                                {req.requester?.full_name ?? 'User'}
                              </p>
                              <p className="text-xs text-slate-600">
                                {getRequesterTypeLabel(req)}
                                {req.requester_department?.name
                                  ? ` • ${req.requester_department.name}`
                                  : ''}
                              </p>
                            </td>
                            <td className="px-4 py-4">
                              <p className="font-medium text-slate-900">{req.equipment?.name}</p>
                              <p className="font-mono text-xs text-slate-500">{req.equipment?.code}</p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                              <p className="font-medium">{formatDateIST(req.from_date)}</p>
                              <p className="text-xs text-slate-500">
                                Due: {formatDateIST(req.due_date)} ({req.days}d)
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-4">
                              <p className="font-semibold text-slate-900">{req.quantity} requested</p>
                              <p className="text-xs font-medium text-emerald-700">
                                {freeUnits} free in window
                              </p>
                            </td>
                            <td className="max-w-xs break-words px-4 py-4 text-slate-700">
                              {req.purpose}
                            </td>
                            <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                              {formatDateTimeIST(req.created_at)}
                            </td>
                            <td className="whitespace-nowrap px-5 py-4">
                              <div className="flex justify-end gap-2">
                                <Button
                                  variant="success"
                                  size="sm"
                                  loading={busyId === req.id}
                                  leftIcon={<Check className="h-4 w-4" />}
                                  onClick={() => void handleApprove(req)}
                                >
                                  Approve
                                </Button>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  disabled={busyId === req.id}
                                  leftIcon={<X className="h-4 w-4" />}
                                  onClick={() => setRejectTarget(req)}
                                >
                                  Reject
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="space-y-3 lg:hidden">
                {pendingIncoming.map((req) => {
                  const freeUnits = freeUnitsByRequestId.get(req.id) ?? 0;
                  return (
                    <Card key={req.id} padding="sm" className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {req.requester?.full_name ?? 'User'}
                          </p>
                          <p className="text-xs text-slate-600">
                            {getRequesterTypeLabel(req)}
                            {req.requester_department?.name
                              ? ` • ${req.requester_department.name}`
                              : ''}
                          </p>
                        </div>
                        <StatusBadge status={req.status} />
                      </div>
                      <div className="space-y-1 text-sm text-slate-700">
                        <p>
                          <strong>Item:</strong> {req.equipment?.name} ({req.equipment?.code})
                        </p>
                        <p>
                          <strong>Dates:</strong> {formatDateIST(req.from_date)} to{' '}
                          {formatDateIST(req.due_date)} ({req.days}d)
                        </p>
                        <p>
                          <strong>Quantity:</strong> {req.quantity} •{' '}
                          <span className="font-medium text-emerald-700">
                            {freeUnits} free in window
                          </span>
                        </p>
                        <p className="break-words">
                          <strong>Purpose:</strong> {req.purpose}
                        </p>
                        <p className="text-xs text-slate-500">
                          Submitted {formatDateTimeIST(req.created_at)}
                        </p>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Button
                          variant="success"
                          fullWidth
                          loading={busyId === req.id}
                          leftIcon={<Check className="h-4 w-4" />}
                          onClick={() => void handleApprove(req)}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="danger"
                          fullWidth
                          disabled={busyId === req.id}
                          leftIcon={<X className="h-4 w-4" />}
                          onClick={() => setRejectTarget(req)}
                        >
                          Reject
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: ISSUE AND RETURNS */}
      {activeTab === 'issue_returns' && (
        <section role="tabpanel" aria-label="Issue and Returns" className="space-y-8">
          {/* Approved -> Ready to Issue */}
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">
              Approved (Ready to Issue)
            </h2>
            {loadingCore ? (
              <ListRowsSkeleton rows={2} />
            ) : approvedBookings.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-6 w-6" />}
                title="No approved bookings waiting for issue"
                description="Once you approve a request, you can issue it here on or after its start date."
              />
            ) : (
              <div className="space-y-3">
                {approvedBookings.map((req) => {
                  const canIssueNow = req.from_date <= todayIST;
                  return (
                    <Card key={req.id} padding="sm" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {req.equipment?.name} ({req.equipment?.code})
                          </span>
                          <Badge variant="blue">{req.quantity} unit(s)</Badge>
                          <StatusBadge status={req.status} />
                        </div>
                        <p className="text-slate-700">
                          Requester: <strong>{req.requester?.full_name}</strong> ({getRequesterTypeLabel(req)}
                          {req.requester_department?.name ? `, ${req.requester_department.name}` : ''})
                        </p>
                        <p className="text-xs text-slate-600">
                          Start: {formatDateIST(req.from_date)} • Due: {formatDateIST(req.due_date)}
                          {!canIssueNow && ' • Cannot issue before start date'}
                        </p>
                      </div>
                      <Button
                        variant="primary"
                        disabled={!canIssueNow}
                        loading={busyId === req.id}
                        leftIcon={<PackageCheck className="h-4 w-4" />}
                        onClick={() => void handleIssue(req.id)}
                        className="shrink-0"
                      >
                        Issue
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Issued -> Mark Returned */}
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">Issued (Awaiting Return)</h2>
            {loadingCore ? (
              <ListRowsSkeleton rows={2} />
            ) : issuedBookings.length === 0 ? (
              <EmptyState
                icon={<RotateCcw className="h-6 w-6" />}
                title="No issued items out right now"
                description="Issued equipment currently with students, staff, or other departments will appear here."
              />
            ) : (
              <div className="space-y-3">
                {issuedBookings.map((req) => {
                  const daysLate = Math.max(0, diffDaysDateKey(todayIST, req.due_date));
                  const isOverdue = daysLate > 0;
                  return (
                    <Card key={req.id} padding="sm" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {req.equipment?.name} ({req.equipment?.code})
                          </span>
                          <Badge variant="blue">{req.quantity} unit(s)</Badge>
                          <StatusBadge status={req.status} />
                          {isOverdue && (
                            <Badge variant="red">Overdue ({daysLate} day{daysLate === 1 ? '' : 's'} late)</Badge>
                          )}
                        </div>
                        <p className="text-slate-700">
                          Requester: <strong>{req.requester?.full_name}</strong> ({getRequesterTypeLabel(req)}
                          {req.requester_department?.name ? `, ${req.requester_department.name}` : ''})
                        </p>
                        <p className="text-xs text-slate-600">
                          Issued: {formatDateTimeIST(req.issued_at)} • Due: {formatDateIST(req.due_date)}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        disabled={busyId === req.id}
                        leftIcon={<RotateCcw className="h-4 w-4" />}
                        onClick={() => setReturnTarget(req)}
                        className="shrink-0"
                      >
                        Mark returned
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: FINES */}
      {activeTab === 'fines' && (
        <section role="tabpanel" aria-label="Fines">
          {loadingCore ? (
            <ListRowsSkeleton rows={3} />
          ) : fineRecords.length === 0 ? (
            <EmptyState
              icon={<IndianRupee className="h-6 w-6" />}
              title="No fines recorded"
              description="Damage, loss, and late-return fines will appear here when recorded."
            />
          ) : (
            <div className="space-y-3">
              {fineRecords.map((req) => (
                <Card key={req.id} padding="sm" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {req.requester?.full_name ?? 'User'}
                      </span>
                      <ConditionBadge condition={req.return_condition} />
                      <FineStatusBadge status={req.fine_status} />
                    </div>
                    <p className="text-slate-700">
                      {req.equipment?.name} ({req.equipment?.code}) •{' '}
                      <strong className="text-slate-900">{formatINR(req.fine_total)}</strong>
                      <span className="text-xs text-slate-500">
                        {' '}
                        (Damage: {formatINR(req.damage_fine)}, Late: {formatINR(req.late_fee)} for {req.late_days}d)
                      </span>
                    </p>
                    {req.fine_reference && (
                      <p className="text-xs text-emerald-800">
                        Receipt / Ref: <strong>{req.fine_reference}</strong>
                      </p>
                    )}
                    {req.fine_note && <p className="text-xs text-slate-600">{req.fine_note}</p>}
                  </div>

                  {req.fine_status === 'unpaid' && (
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Button
                        variant="success"
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() => {
                          setFineTarget(req);
                          setFineMode('paid');
                        }}
                      >
                        Mark paid
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() => {
                          setFineTarget(req);
                          setFineMode('waive');
                        }}
                      >
                        Waive
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: INVENTORY */}
      {activeTab === 'inventory' && (
        <section role="tabpanel" aria-label="Department Inventory" className="space-y-4">
          <Card padding="sm">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Search inventory"
                type="search"
                placeholder="Search by name or code..."
                value={invSearch}
                onChange={(e) => setInvSearch(e.target.value)}
              />
              <Select
                label="Filter by category"
                value={invCategory}
                options={invCategoryOptions}
                onChange={(e) => setInvCategory(e.target.value as EquipmentCategory | '')}
              />
            </div>
          </Card>

          {loadingInventory ? (
            <ListRowsSkeleton rows={4} />
          ) : inventoryItems.length === 0 ? (
            <EmptyState
              icon={<Package className="h-6 w-6" />}
              title="No equipment found"
              description="Try clearing your filters or click Add equipment."
            />
          ) : (
            <>
              <Card padding="none" className="hidden overflow-hidden xl:block">
                <div className="table-scroll">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        <th scope="col" className="px-4 py-3.5">Name</th>
                        <th scope="col" className="px-3 py-3.5">Code</th>
                        <th scope="col" className="px-3 py-3.5">Category</th>
                        <th scope="col" className="px-3 py-3.5">Location</th>
                        <th scope="col" className="px-3 py-3.5">Total</th>
                        <th scope="col" className="px-3 py-3.5">Res. today</th>
                        <th scope="col" className="px-3 py-3.5">Free today</th>
                        <th scope="col" className="px-3 py-3.5">Dmg fine</th>
                        <th scope="col" className="px-3 py-3.5">Late/day</th>
                        <th scope="col" className="px-3 py-3.5">Active</th>
                        <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {inventoryItems.map((item) => (
                        <tr key={item.id} className={item.is_active ? '' : 'bg-slate-50/70'}>
                          <td className="px-4 py-3.5 font-semibold text-slate-900">{item.name}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs font-semibold text-brand-700">
                            {item.code}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <EquipmentCategoryBadge category={item.category} />
                          </td>
                          <td className="px-3 py-3.5 text-slate-700">{item.location || '—'}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-semibold">{item.total_quantity}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-amber-700">{item.reserved_today}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 font-semibold text-emerald-700">
                            {item.free_today}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5">{formatINR(item.default_damage_fine)}</td>
                          <td className="whitespace-nowrap px-3 py-3.5">{formatINR(item.late_fee_per_day)}</td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <Badge variant={item.is_active ? 'green' : 'slate'}>
                              {item.is_active ? 'Active' : 'Inactive'}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                leftIcon={<Edit3 className="h-4 w-4" />}
                                onClick={() => {
                                  setEditingEquipment(item);
                                  setEquipmentModalOpen(true);
                                }}
                              >
                                Edit
                              </Button>
                              <Button
                                variant={item.is_active ? 'outline' : 'secondary'}
                                size="sm"
                                loading={busyId === item.id}
                                leftIcon={<Power className="h-4 w-4" />}
                                onClick={() => void handleToggleEquipmentActive(item)}
                              >
                                {item.is_active ? 'Deactivate' : 'Reactivate'}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="space-y-3 xl:hidden">
                {inventoryItems.map((item) => (
                  <Card key={item.id} padding="sm" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs font-semibold text-brand-700">{item.code}</p>
                      </div>
                      <Badge variant={item.is_active ? 'green' : 'slate'}>
                        {item.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <EquipmentCategoryBadge category={item.category} />
                      <span>{item.location || 'No location'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                      <p>Total: <strong>{item.total_quantity}</strong></p>
                      <p>Free today: <strong className="text-emerald-700">{item.free_today}</strong></p>
                      <p>Damage fine: <strong>{formatINR(item.default_damage_fine)}</strong></p>
                      <p>Late/day: <strong>{formatINR(item.late_fee_per_day)}</strong></p>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Button
                        variant="outline"
                        fullWidth
                        leftIcon={<Edit3 className="h-4 w-4" />}
                        onClick={() => {
                          setEditingEquipment(item);
                          setEquipmentModalOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant={item.is_active ? 'outline' : 'secondary'}
                        fullWidth
                        loading={busyId === item.id}
                        leftIcon={<Power className="h-4 w-4" />}
                        onClick={() => void handleToggleEquipmentActive(item)}
                      >
                        {item.is_active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              <Pagination
                page={inventoryPage}
                pageSize={INVENTORY_PAGE_SIZE}
                totalCount={inventoryTotal}
                onPageChange={setInventoryPage}
                disabled={loadingInventory}
              />
            </>
          )}
        </section>
      )}

      {/* TAB 5: REQUEST FROM OTHER DEPARTMENTS */}
      {activeTab === 'other_depts' && (
        <section role="tabpanel" aria-label="Request From Other Departments">
          <BookingWorkspace
            excludeDepartmentId={departmentId}
            onBookingChanged={() => void loadCoreData()}
          />
        </section>
      )}

      {/* TAB 6: AVAILABILITY (30-Day Calendar) */}
      {activeTab === 'availability' && (
        <section role="tabpanel" aria-label="30-Day Availability" className="space-y-4">
          <Card padding="sm" className="max-w-md">
            <Select
              label="Select equipment item"
              value={availEquipId}
              options={availItemOptions}
              onChange={(e) => setAvailEquipId(e.target.value)}
              disabled={availItemOptions.length === 0}
            />
          </Card>

          {loadingAvail ? (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Spinner size="sm" className="text-brand-700" />
              <span>Loading 30-day calendar...</span>
            </div>
          ) : availRows.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-6 w-6" />}
              title="No availability data"
              description="Add equipment items to view their 30-day calendar."
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="table-scroll">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-5 py-3">Date (IST)</th>
                      <th scope="col" className="px-4 py-3 text-right">Total</th>
                      <th scope="col" className="px-4 py-3 text-right">Reserved</th>
                      <th scope="col" className="px-5 py-3 text-right">Free</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {availRows.map((row) => (
                      <tr key={row.day} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-2.5 font-medium text-slate-900">
                          {formatDateIST(row.day)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-600">
                          {row.total}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right text-amber-700">
                          {row.reserved}
                        </td>
                        <td
                          className={`whitespace-nowrap px-5 py-2.5 text-right font-semibold ${
                            row.free > 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {row.free}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </section>
      )}

      {/* Modals */}
      <RejectRequestModal
        request={rejectTarget}
        loading={Boolean(rejectTarget && busyId === rejectTarget.id)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleReject}
      />

      <ReturnModal
        request={returnTarget}
        loading={Boolean(returnTarget && busyId === returnTarget.id)}
        onClose={() => setReturnTarget(null)}
        onConfirm={handleReturn}
      />

      <FineActionModal
        mode={fineMode}
        request={fineTarget}
        loading={Boolean(fineTarget && busyId === fineTarget.id)}
        onClose={() => {
          setFineTarget(null);
          setFineMode(null);
        }}
        onConfirmPaid={handleMarkPaid}
        onConfirmWaive={handleWaive}
      />

      <EquipmentFormModal
        open={equipmentModalOpen}
        editingItem={editingEquipment}
        onClose={() => setEquipmentModalOpen(false)}
        onSubmit={handleSaveEquipment}
      />
    </AppShell>
  );
}
