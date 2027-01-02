import { supabase } from './supabase';
import type {
  CatalogStatusRow,
  CreateRequestPayload,
  DayAvailability,
  Department,
  Equipment,
  EquipmentCategory,
  EquipmentPayload,
  EquipmentRequest,
  EquipmentWithDepartment,
  EquipmentWithStatus,
  PaginatedResult,
  ProfileWithDepartment,
  RequestWithDetails,
  RequestWithEquipment,
  ReturnCondition,
} from '../types/database';

/**
 * Department codes allowed for student accounts and student dashboard views.
 */
export const STUDENT_DEPARTMENT_CODES = new Set<string>([
  'AUTO',
  'BME',
  'CSE',
  'CIVIL',
  'CSD',
  'IOT',
  'CYS',
  'ECE',
  'EEE',
  'MECH',
  'IT',
  'SFE',
  'MCA',
  'MBA',
  'AIDS',
]);

export function isStudentDepartmentCode(code: string): boolean {
  return STUDENT_DEPARTMENT_CODES.has(code.toUpperCase());
}

/**
 * Fetches active departments (readable both before and after login).
 */
export async function fetchActiveDepartments(): Promise<Department[]> {
  const { data, error } = await supabase
    .from('departments')
    .select('id, name, code, kind, student_selectable, visible_to_students, is_active')
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (!error) {
    return data ?? [];
  }

  // Fallback for projects still on 0002 schema before 0003_booking_and_fines.sql is run
  const { data: basicData, error: basicError } = await supabase
    .from('departments')
    .select('id, name, code, is_active')
    .eq('is_active', true)
    .order('name', { ascending: true });

  if (basicError) throw basicError;

  return (basicData ?? []).map((row) => {
    const isAdmin = row.code === 'ADMIN' || row.code === 'GEN';
    const isStudentAllowed = isStudentDepartmentCode(row.code);
    return {
      id: row.id,
      name: row.name,
      code: row.code,
      kind: isAdmin ? 'administrative' : 'academic_ug',
      student_selectable: isStudentAllowed,
      visible_to_students: isStudentAllowed,
      is_active: row.is_active,
    };
  });
}

/**
 * Fetches the signed-in user's profile joined with their department.
 */
export async function fetchProfileById(userId: string): Promise<ProfileWithDepartment | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      `
      id,
      full_name,
      email,
      role,
      user_type,
      department_id,
      created_at,
      department:departments!profiles_department_id_fkey (
        id,
        name,
        code,
        kind,
        student_selectable,
        visible_to_students,
        is_active
      )
    `
    )
    .eq('id', userId)
    .maybeSingle();

  if (!error) {
    return (data as ProfileWithDepartment | null) ?? null;
  }

  // Fallback for projects still on 0002 schema before 0003_booking_and_fines.sql is run
  const { data: basicData, error: basicError } = await supabase
    .from('profiles')
    .select(
      `
      id,
      full_name,
      email,
      role,
      user_type,
      department_id,
      created_at,
      department:departments!profiles_department_id_fkey (
        id,
        name,
        code,
        is_active
      )
    `
    )
    .eq('id', userId)
    .maybeSingle();

  if (basicError) throw basicError;
  if (!basicData) return null;

  const raw = basicData as unknown as {
    id: string;
    full_name: string;
    email: string;
    role: 'user' | 'department';
    user_type: 'student' | 'staff' | null;
    department_id: string;
    created_at: string;
    department: { id: string; name: string; code: string; is_active: boolean } | null;
  };
  const isAdmin = raw.department?.code === 'ADMIN' || raw.department?.code === 'GEN';
  const isStudentAllowed = raw.department?.code
    ? isStudentDepartmentCode(raw.department.code)
    : false;

  return {
    ...raw,
    department: raw.department
      ? {
          ...raw.department,
          kind: isAdmin ? 'administrative' : 'academic_ug',
          student_selectable: isStudentAllowed,
          visible_to_students: isStudentAllowed,
        }
      : null,
  };
}

/**
 * Batch-fetches reserved_today, free_today, and next_available_date for equipment IDs.
 */
export async function fetchCatalogStatus(
  equipmentIds: string[],
  day?: string | null
): Promise<Map<string, CatalogStatusRow>> {
  const map = new Map<string, CatalogStatusRow>();
  if (equipmentIds.length === 0) return map;

  const { data, error } = await supabase.rpc('get_catalog_status', {
    p_equipment_ids: equipmentIds,
    p_day: day || null,
  });

  if (error) throw error;
  for (const row of data ?? []) {
    map.set(row.equipment_id, row);
  }
  return map;
}

export interface CatalogQueryParams {
  search?: string;
  departmentId?: string;
  category?: EquipmentCategory | '';
  availableDate?: string;
  excludeDepartmentId?: string;
  page?: number;
  pageSize?: number;
}

/**
 * Server-side paginated catalog query for active equipment.
 * RLS automatically hides visible_to_students=false departments from students.
 */
export async function fetchEquipmentCatalog({
  search = '',
  departmentId = '',
  category = '',
  availableDate = '',
  excludeDepartmentId = '',
  page = 1,
  pageSize = 12,
}: CatalogQueryParams): Promise<PaginatedResult<EquipmentWithStatus>> {
  let query = supabase
    .from('equipment')
    .select(
      `
      id,
      department_id,
      name,
      code,
      category,
      location,
      description,
      image_url,
      dimensions,
      total_quantity,
      default_damage_fine,
      late_fee_per_day,
      is_active,
      created_at,
      department:departments!equipment_department_id_fkey (
        id,
        name,
        code
      )
    `,
      { count: 'exact' }
    )
    .eq('is_active', true);

  if (departmentId) {
    query = query.eq('department_id', departmentId);
  }

  if (excludeDepartmentId) {
    query = query.neq('department_id', excludeDepartmentId);
  }

  if (category) {
    query = query.eq('category', category);
  }

  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/[%_,]/g, ' ').trim();
    if (escaped) {
      query = query.or(`name.ilike.%${escaped}%,code.ilike.%${escaped}%`);
    }
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order('name', { ascending: true })
    .order('code', { ascending: true })
    .range(from, to);

  if (error) throw error;

  const rows = (data ?? []) as EquipmentWithDepartment[];
  const statusMap = await fetchCatalogStatus(
    rows.map((r) => r.id),
    availableDate || null
  );

  const enriched: EquipmentWithStatus[] = rows.map((row) => {
    const st = statusMap.get(row.id);
    return {
      ...row,
      reserved_today: st?.reserved_today ?? 0,
      free_today: st?.free_today ?? row.total_quantity,
      next_available_date: st?.next_available_date ?? null,
    };
  });

  return {
    items: enriched,
    totalCount: count ?? enriched.length,
    page,
    pageSize,
  };
}

/**
 * Fetches active equipment items for the booking dropdown.
 * Optionally excludes a department (used when a department admin requests from other departments).
 */
export async function fetchActiveEquipmentForDropdown(
  excludeDepartmentId?: string
): Promise<EquipmentWithDepartment[]> {
  let query = supabase
    .from('equipment')
    .select(
      `
      id,
      department_id,
      name,
      code,
      category,
      location,
      description,
      image_url,
      dimensions,
      total_quantity,
      default_damage_fine,
      late_fee_per_day,
      is_active,
      created_at,
      department:departments!equipment_department_id_fkey (
        id,
        name,
        code
      )
    `
    )
    .eq('is_active', true);

  if (excludeDepartmentId) {
    query = query.neq('department_id', excludeDepartmentId);
  }

  const { data, error } = await query.order('name', { ascending: true }).order('code', { ascending: true });
  if (error) throw error;
  return (data ?? []) as EquipmentWithDepartment[];
}

export interface InventoryQueryParams {
  departmentId: string;
  search?: string;
  category?: EquipmentCategory | '';
  page?: number;
  pageSize?: number;
}

/**
 * Server-side paginated inventory query for a department's own equipment (active & inactive).
 */
export async function fetchDepartmentInventory({
  departmentId,
  search = '',
  category = '',
  page = 1,
  pageSize = 10,
}: InventoryQueryParams): Promise<PaginatedResult<EquipmentWithStatus>> {
  let query = supabase
    .from('equipment')
    .select(
      `
      id,
      department_id,
      name,
      code,
      category,
      location,
      description,
      image_url,
      dimensions,
      total_quantity,
      default_damage_fine,
      late_fee_per_day,
      is_active,
      created_at,
      department:departments!equipment_department_id_fkey (
        id,
        name,
        code
      )
    `,
      { count: 'exact' }
    )
    .eq('department_id', departmentId);

  if (category) {
    query = query.eq('category', category);
  }

  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/[%_,]/g, ' ').trim();
    if (escaped) {
      query = query.or(`name.ilike.%${escaped}%,code.ilike.%${escaped}%`);
    }
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await query
    .order('is_active', { ascending: false })
    .order('name', { ascending: true })
    .order('code', { ascending: true })
    .range(from, to);

  if (error) throw error;

  const rows = (data ?? []) as EquipmentWithDepartment[];
  const statusMap = await fetchCatalogStatus(rows.map((r) => r.id));

  const enriched: EquipmentWithStatus[] = rows.map((row) => {
    const st = statusMap.get(row.id);
    return {
      ...row,
      reserved_today: st?.reserved_today ?? 0,
      free_today: st?.free_today ?? row.total_quantity,
      next_available_date: st?.next_available_date ?? null,
    };
  });

  return {
    items: enriched,
    totalCount: count ?? enriched.length,
    page,
    pageSize,
  };
}

/**
 * Fetches all equipment items owned by a department (for counts & 30-day availability calendar).
 */
export async function fetchAllDepartmentEquipment(departmentId: string): Promise<Equipment[]> {
  const { data, error } = await supabase
    .from('equipment')
    .select(
      'id, department_id, name, code, category, location, description, image_url, dimensions, total_quantity, default_damage_fine, late_fee_per_day, is_active, created_at'
    )
    .eq('department_id', departmentId)
    .order('name', { ascending: true })
    .order('code', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

/**
 * Fetches daily availability (total, reserved, free) for an equipment item over [fromDate, toDate].
 */
export async function fetchAvailability(
  equipmentId: string,
  fromDate: string,
  toDate: string
): Promise<DayAvailability[]> {
  const { data, error } = await supabase.rpc('get_availability', {
    p_equipment_id: equipmentId,
    p_from: fromDate,
    p_to: toDate,
  });

  if (error) throw error;
  return data ?? [];
}

/**
 * Finds the earliest start date >= earliestDate where quantity units are free for days.
 */
export async function findNextAvailableDate(
  equipmentId: string,
  quantity: number,
  days: number,
  earliestDate: string
): Promise<string | null> {
  const { data, error } = await supabase.rpc('find_next_available', {
    p_equipment_id: equipmentId,
    p_quantity: quantity,
    p_days: days,
    p_earliest: earliestDate,
  });

  if (error) throw error;
  return data ?? null;
}

/**
 * Checks whether the given user currently has any unpaid fines.
 */
export async function checkHasUnpaidFines(userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('has_unpaid_fines', {
    p_user: userId,
  });
  if (error) throw error;
  return Boolean(data);
}

/**
 * Fetches the signed-in user's (or department admin's outgoing) bookings.
 */
export async function fetchMyBookings(requesterId: string): Promise<RequestWithEquipment[]> {
  const { data, error } = await supabase
    .from('requests')
    .select(
      `
      id,
      requester_id,
      requester_department_id,
      equipment_id,
      quantity,
      from_date,
      days,
      due_date,
      purpose,
      status,
      rejection_reason,
      reviewed_by,
      issued_at,
      returned_at,
      return_condition,
      damage_fine,
      late_days,
      late_fee,
      fine_total,
      fine_status,
      fine_reference,
      fine_note,
      created_at,
      updated_at,
      equipment:equipment!requests_equipment_id_fkey (
        id,
        name,
        code,
        category,
        location,
        total_quantity,
        default_damage_fine,
        late_fee_per_day,
        department_id,
        is_active,
        department:departments!equipment_department_id_fkey (
          id,
          name,
          code
        )
      )
    `
    )
    .eq('requester_id', requesterId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as RequestWithEquipment[];
}

/**
 * Fetches all bookings involving the signed-in department (incoming & outgoing).
 */
export async function fetchDepartmentRequests(): Promise<RequestWithDetails[]> {
  const { data, error } = await supabase
    .from('requests')
    .select(
      `
      id,
      requester_id,
      requester_department_id,
      equipment_id,
      quantity,
      from_date,
      days,
      due_date,
      purpose,
      status,
      rejection_reason,
      reviewed_by,
      issued_at,
      returned_at,
      return_condition,
      damage_fine,
      late_days,
      late_fee,
      fine_total,
      fine_status,
      fine_reference,
      fine_note,
      created_at,
      updated_at,
      equipment:equipment!requests_equipment_id_fkey (
        id,
        name,
        code,
        category,
        location,
        total_quantity,
        default_damage_fine,
        late_fee_per_day,
        department_id,
        is_active,
        department:departments!equipment_department_id_fkey (
          id,
          name,
          code
        )
      ),
      requester:profiles!requests_requester_id_fkey (
        id,
        full_name,
        email,
        role,
        user_type,
        department_id,
        department:departments!profiles_department_id_fkey (
          id,
          name,
          code
        )
      ),
      requester_department:departments!requests_requester_department_id_fkey (
        id,
        name,
        code
      )
    `
    )
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as RequestWithDetails[];
}

export async function createRequest(payload: CreateRequestPayload): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('create_request', {
    p_equipment_id: payload.equipmentId,
    p_quantity: payload.quantity,
    p_from_date: payload.fromDate,
    p_days: payload.days,
    p_purpose: payload.purpose.trim(),
  });
  if (error) throw error;
  return data;
}

export async function approveRequest(requestId: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('approve_request', {
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

export async function rejectRequest(requestId: string, reason: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('reject_request', {
    p_request_id: requestId,
    p_reason: reason.trim(),
  });
  if (error) throw error;
  return data;
}

export async function cancelRequest(requestId: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('cancel_request', {
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

export async function issueRequest(requestId: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('issue_request', {
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

export async function returnRequest(
  requestId: string,
  condition: ReturnCondition,
  damageFine: number,
  note: string
): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('return_request', {
    p_request_id: requestId,
    p_condition: condition,
    p_damage_fine: damageFine,
    p_note: note.trim(),
  });
  if (error) throw error;
  return data;
}

export async function markFinePaid(requestId: string, reference: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('mark_fine_paid', {
    p_request_id: requestId,
    p_reference: reference.trim(),
  });
  if (error) throw error;
  return data;
}

export async function waiveFine(requestId: string, reason: string): Promise<EquipmentRequest> {
  const { data, error } = await supabase.rpc('waive_fine', {
    p_request_id: requestId,
    p_reason: reason.trim(),
  });
  if (error) throw error;
  return data;
}

export async function addEquipment(payload: EquipmentPayload): Promise<Equipment> {
  const { data, error } = await supabase.rpc('add_equipment', {
    p_name: payload.name.trim(),
    p_code: payload.code.trim().toUpperCase(),
    p_category: payload.category,
    p_location: payload.location?.trim() || null,
    p_description: payload.description?.trim() || null,
    p_total: payload.total_quantity,
    p_default_fine: payload.default_damage_fine,
    p_late_fee: payload.late_fee_per_day,
    p_is_active: payload.is_active,
    p_image_url: payload.image_url?.trim() || null,
    p_dimensions: payload.dimensions?.trim() || null,
  });
  if (error) throw error;
  return data;
}

export async function updateEquipment(id: string, payload: EquipmentPayload): Promise<Equipment> {
  const { data, error } = await supabase.rpc('update_equipment', {
    p_equipment_id: id,
    p_name: payload.name.trim(),
    p_code: payload.code.trim().toUpperCase(),
    p_category: payload.category,
    p_location: payload.location?.trim() || null,
    p_description: payload.description?.trim() || null,
    p_total: payload.total_quantity,
    p_default_fine: payload.default_damage_fine,
    p_late_fee: payload.late_fee_per_day,
    p_is_active: payload.is_active,
    p_image_url: payload.image_url?.trim() || null,
    p_dimensions: payload.dimensions?.trim() || null,
  });
  if (error) throw error;
  return data;
}

export async function setEquipmentActive(id: string, isActive: boolean): Promise<Equipment> {
  const { data, error } = await supabase.rpc('set_equipment_active', {
    p_equipment_id: id,
    p_is_active: isActive,
  });
  if (error) throw error;
  return data;
}
