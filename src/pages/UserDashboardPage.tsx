import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  IndianRupee,
  Layers,
  MapPin,
  PackageCheck,
  PackageSearch,
  Ruler,
  Search,
} from 'lucide-react';
import { AppShell, getUserAffiliationLabel } from '../components/layout/AppShell';
import { EquipmentIcon } from '../components/shared/EquipmentIcon';
import { StatCard } from '../components/shared/StatCard';
import { EQUIPMENT_CATEGORIES, EquipmentCategoryBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import {
  fetchActiveDepartments,
  fetchEquipmentCatalog,
  fetchMyBookings,
  isStudentDepartmentCode,
} from '../lib/api';
import { CAMPUS_BLOCKS } from '../lib/blocks';
import { formatDateIST, formatINR, getTodayDateIST } from '../lib/datetime';
import { getFriendlyErrorMessage } from '../lib/errors';
import type {
  Department,
  EquipmentCategory,
  EquipmentWithStatus,
  RequestWithEquipment,
} from '../types/database';

const CATALOG_PAGE_SIZE = 12;

export function UserDashboardPage() {
  const { user, profile } = useAuth();
  const todayIST = useMemo(() => getTodayDateIST(), []);
  const affiliation = getUserAffiliationLabel(profile);
  const isStudent = profile?.user_type === 'student';

  // Filters & Pagination
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<EquipmentCategory | ''>('');
  const [availableDate, setAvailableDate] = useState('');
  const [page, setPage] = useState(1);

  // Catalog state
  const [catalogItems, setCatalogItems] = useState<EquipmentWithStatus[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Summary bookings state
  const [bookings, setBookings] = useState<RequestWithEquipment[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);

  useEffect(() => {
    void fetchActiveDepartments()
      .then((list) => {
        setDepartments(
          isStudent
            ? list.filter((d) => d.visible_to_students && isStudentDepartmentCode(d.code))
            : list
        );
      })
      .catch(() => undefined);
  }, [isStudent]);

  useEffect(() => {
    if (!user?.id) return;
    setLoadingBookings(true);
    fetchMyBookings(user.id)
      .then(setBookings)
      .catch((error) => toast.error(getFriendlyErrorMessage(error, 'Could not load your bookings.')))
      .finally(() => setLoadingBookings(false));
  }, [user?.id]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, departmentFilter, categoryFilter, availableDate]);

  const loadCatalog = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoadingCatalog(true);
      }
      try {
        const result = await fetchEquipmentCatalog({
          search: debouncedSearch,
          departmentId: departmentFilter,
          category: categoryFilter,
          availableDate,
          page: targetPage,
          pageSize: CATALOG_PAGE_SIZE,
        });
        setCatalogItems((prev) => (append ? [...prev, ...result.items] : result.items));
        setTotalCount(result.totalCount);
      } catch (error) {
        toast.error(getFriendlyErrorMessage(error, 'Could not load equipment catalog.'));
      } finally {
        setLoadingCatalog(false);
        setLoadingMore(false);
      }
    },
    [debouncedSearch, departmentFilter, categoryFilter, availableDate]
  );

  useEffect(() => {
    void loadCatalog(1, false);
  }, [loadCatalog]);

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    void loadCatalog(nextPage, true);
  };

  const stats = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const approved = bookings.filter((b) => b.status === 'approved').length;
    const issued = bookings.filter((b) => b.status === 'issued').length;
    const overdue = bookings.filter((b) => b.status === 'issued' && b.due_date < todayIST).length;
    const unpaidFines = bookings.filter((b) => b.fine_status === 'unpaid');
    const finesTotal = unpaidFines.reduce((sum, b) => sum + Number(b.fine_total || 0), 0);
    return {
      pending,
      approved,
      issued,
      overdue,
      finesCount: unpaidFines.length,
      finesTotal,
    };
  }, [bookings, todayIST]);

  const departmentOptions = useMemo(
    () => [
      { value: '', label: 'All departments' },
      ...departments.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` })),
    ],
    [departments]
  );

  const categoryOptions = useMemo(
    () => [{ value: '', label: 'All categories' }, ...EQUIPMENT_CATEGORIES],
    []
  );

  const hasActiveFilters = Boolean(
    searchInput.trim() || departmentFilter || categoryFilter || availableDate
  );

  const clearFilters = () => {
    setSearchInput('');
    setDepartmentFilter('');
    setCategoryFilter('');
    setAvailableDate('');
    setPage(1);
  };

  return (
    <AppShell
      title={`Welcome, ${profile?.full_name ?? 'User'}`}
      subtitle={
        affiliation
          ? `${affiliation} • Browse KSRCE department equipment and manage your bookings.`
          : 'Browse KSRCE department equipment and manage your bookings.'
      }
      headerAction={
        <Link to="/user/bookings" className="block sm:inline-block">
          <Button variant="primary" fullWidth leftIcon={<CalendarPlus className="h-4 w-4" />}>
            My Bookings &amp; Request
          </Button>
        </Link>
      }
    >
      {/* Summary Cards */}
      <section
        aria-label="Booking summary"
        className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <StatCard
          label="Pending requests"
          count={stats.pending}
          icon={<Clock className="h-6 w-6" />}
          accentClass="bg-amber-50 text-amber-700"
          loading={loadingBookings}
        />
        <StatCard
          label="Approved"
          count={stats.approved}
          icon={<CheckCircle2 className="h-6 w-6" />}
          accentClass="bg-emerald-50 text-emerald-700"
          loading={loadingBookings}
        />
        <StatCard
          label="Issued (with me)"
          count={stats.issued}
          icon={<PackageCheck className="h-6 w-6" />}
          accentClass="bg-indigo-50 text-indigo-700"
          loading={loadingBookings}
        />
        <StatCard
          label="Overdue"
          count={stats.overdue}
          icon={<AlertTriangle className="h-6 w-6" />}
          accentClass="bg-red-50 text-red-700"
          loading={loadingBookings}
        />
        <Card padding="md" className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-600">Fines due</p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {loadingBookings ? '—' : formatINR(stats.finesTotal)}
            </p>
            <p className="text-xs text-slate-500">
              {stats.finesCount} unpaid item{stats.finesCount === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
            <IndianRupee className="h-6 w-6" />
          </div>
        </Card>
      </section>

      {/* Campus Block Directory */}
      <section aria-labelledby="campus-blocks-heading" className="mb-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="campus-blocks-heading" className="text-lg font-bold text-brand-900">
            Campus Blocks (A–I)
          </h2>
          <p className="text-xs font-medium text-amber-700">Department &amp; staff room locations</p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {CAMPUS_BLOCKS.map((item) => (
            <div
              key={item.block}
              className="rounded-xl border border-cream-300 border-t-2 border-t-amber-500 bg-white px-3 py-2.5 shadow-sm shadow-brand-900/5"
            >
              <p className="text-xs font-bold uppercase tracking-wide text-brand-900">
                {item.label}
              </p>
              <p className="mt-1 text-xs leading-snug text-brand-700/85">
                {item.departments.join(', ')}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Equipment Catalog */}
      <section aria-labelledby="catalog-heading" className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="catalog-heading" className="text-xl font-bold text-slate-900">
              Equipment Catalog
            </h2>
            <p className="text-sm text-slate-600">
              Showing {catalogItems.length} of {totalCount} active item{totalCount === 1 ? '' : 's'}
            </p>
          </div>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear all filters
            </Button>
          )}
        </div>

        {/* Search & Filters */}
        <Card padding="sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Search"
              type="search"
              placeholder="Name or code (e.g. CSE-PRJ-01)"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Select
              label="Department"
              value={departmentFilter}
              options={departmentOptions}
              onChange={(e) => setDepartmentFilter(e.target.value)}
            />
            <Select
              label="Category"
              value={categoryFilter}
              options={categoryOptions}
              onChange={(e) => setCategoryFilter(e.target.value as EquipmentCategory | '')}
            />
            <Input
              label="Available on (IST)"
              type="date"
              min={todayIST}
              value={availableDate}
              onChange={(e) => setAvailableDate(e.target.value)}
            />
          </div>
        </Card>

        {loadingCatalog ? (
          <CardGridSkeleton count={6} />
        ) : catalogItems.length === 0 ? (
          <EmptyState
            icon={<PackageSearch className="h-6 w-6" />}
            title={hasActiveFilters ? 'No matching equipment found' : 'No active equipment available'}
            description={
              hasActiveFilters
                ? 'Try adjusting your search term, department, category, or date.'
                : 'Departments have not listed any active equipment yet.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="outline" leftIcon={<Search className="h-4 w-4" />} onClick={clearFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {catalogItems.map((item) => (
                <Card
                  key={item.id}
                  padding="none"
                  className="overflow-hidden transition-shadow hover:shadow-md"
                >
                  <div className="flex flex-col sm:flex-row">
                    {/* Landscape Equipment Image */}
                    <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-slate-100 sm:aspect-auto sm:w-56 md:w-64">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-brand-50 text-brand-700">
                          <EquipmentIcon category={item.category} />
                        </div>
                      )}
                      <div className="absolute left-2.5 top-2.5">
                        <EquipmentCategoryBadge category={item.category} />
                      </div>
                    </div>

                    {/* Details */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <h3 className="truncate text-base font-semibold text-slate-900">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs font-semibold uppercase tracking-wide text-brand-700">
                          {item.code}
                        </p>

                        <div className="mt-2.5 space-y-1 text-sm text-slate-600">
                          <p className="flex items-center gap-1.5">
                            <Building2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            <span className="truncate font-medium text-slate-800">
                              {item.department?.name ?? 'Department'}{' '}
                              {item.department?.code ? `(${item.department.code})` : ''}
                            </span>
                          </p>
                          {item.dimensions && (
                            <p className="flex items-center gap-1.5">
                              <Ruler className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate text-xs font-medium text-slate-700">
                                {item.dimensions}
                              </span>
                            </p>
                          )}
                          {item.location && (
                            <p className="flex items-center gap-1.5">
                              <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate">{item.location}</span>
                            </p>
                          )}
                          <p className="flex items-center gap-1.5">
                            <Layers className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                            <span>
                              Total quantity:{' '}
                              <strong className="text-slate-900">{item.total_quantity}</strong>
                            </span>
                          </p>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              item.free_today > 0
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {availableDate ? 'Available on date' : 'Available now'}: {item.free_today}{' '}
                            / {item.total_quantity}
                          </span>

                          {item.free_today === 0 && item.next_available_date && (
                            <span className="text-xs font-medium text-slate-600">
                              Next available: {formatDateIST(item.next_available_date)}
                            </span>
                          )}
                        </div>
                      </div>

                      <Link to={`/user/bookings?equipment=${encodeURIComponent(item.id)}`}>
                        <Button variant="secondary" fullWidth size="sm">
                          Request
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {catalogItems.length < totalCount && (
              <div className="flex justify-center pt-2">
                <Button
                  variant="outline"
                  size="lg"
                  loading={loadingMore}
                  onClick={handleLoadMore}
                >
                  Load more ({totalCount - catalogItems.length} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </AppShell>
  );
}
