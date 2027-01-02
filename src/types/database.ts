export type UserRole = 'user' | 'department';

export type UserType = 'student' | 'staff';

export type DepartmentKind = 'academic_ug' | 'postgraduate' | 'science_humanities' | 'administrative';

export type EquipmentCategory =
  | 'projector'
  | 'speaker'
  | 'microphone'
  | 'laptop'
  | 'camera'
  | 'printer'
  | 'whiteboard'
  | 'room'
  | 'instrument'
  | 'other';

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'issued' | 'returned';

export type ReturnCondition = 'good' | 'damaged' | 'lost';

export type FineStatus = 'none' | 'unpaid' | 'paid' | 'waived';

export type Department = {
  id: string;
  name: string;
  code: string;
  kind: DepartmentKind;
  student_selectable: boolean;
  visible_to_students: boolean;
  is_active: boolean;
};

export type Profile = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  user_type: UserType | null;
  department_id: string;
  created_at: string;
};

export type ProfileWithDepartment = Profile & {
  department: Pick<
    Department,
    'id' | 'name' | 'code' | 'kind' | 'student_selectable' | 'visible_to_students' | 'is_active'
  > | null;
};

export type Equipment = {
  id: string;
  department_id: string;
  name: string;
  code: string;
  category: EquipmentCategory;
  location: string | null;
  description: string | null;
  image_url: string | null;
  dimensions: string | null;
  total_quantity: number;
  default_damage_fine: number;
  late_fee_per_day: number;
  is_active: boolean;
  created_at: string;
};

export type EquipmentWithDepartment = Equipment & {
  department: Pick<Department, 'id' | 'name' | 'code'> | null;
};

export type CatalogStatusRow = {
  equipment_id: string;
  reserved_today: number;
  free_today: number;
  next_available_date: string | null;
};

export type EquipmentWithStatus = EquipmentWithDepartment & {
  reserved_today: number;
  free_today: number;
  next_available_date: string | null;
};

export type EquipmentRequest = {
  id: string;
  requester_id: string;
  requester_department_id: string | null;
  equipment_id: string;
  quantity: number;
  from_date: string;
  days: number;
  due_date: string;
  purpose: string;
  status: RequestStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  issued_at: string | null;
  returned_at: string | null;
  return_condition: ReturnCondition | null;
  damage_fine: number;
  late_days: number;
  late_fee: number;
  fine_total: number;
  fine_status: FineStatus;
  fine_reference: string | null;
  fine_note: string | null;
  created_at: string;
  updated_at: string;
};

export type RequestWithEquipment = EquipmentRequest & {
  equipment:
    | (Pick<
        Equipment,
        | 'id'
        | 'name'
        | 'code'
        | 'category'
        | 'location'
        | 'total_quantity'
        | 'default_damage_fine'
        | 'late_fee_per_day'
        | 'department_id'
        | 'is_active'
      > & {
        department: Pick<Department, 'id' | 'name' | 'code'> | null;
      })
    | null;
};

export type RequestWithDetails = RequestWithEquipment & {
  requester:
    | (Pick<Profile, 'id' | 'full_name' | 'email' | 'role' | 'user_type' | 'department_id'> & {
        department: Pick<Department, 'id' | 'name' | 'code'> | null;
      })
    | null;
  requester_department: Pick<Department, 'id' | 'name' | 'code'> | null;
};

export type DayAvailability = {
  day: string;
  total: number;
  reserved: number;
  free: number;
};

export type EquipmentPayload = {
  name: string;
  code: string;
  category: EquipmentCategory;
  location: string | null;
  description: string | null;
  image_url: string | null;
  dimensions: string | null;
  total_quantity: number;
  default_damage_fine: number;
  late_fee_per_day: number;
  is_active: boolean;
};

export type CreateRequestPayload = {
  equipmentId: string;
  quantity: number;
  fromDate: string;
  days: number;
  purpose: string;
};

export type PaginatedResult<T> = {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
};

export type Database = {
  public: {
    Tables: {
      departments: {
        Row: Department;
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      department_accounts: {
        Row: { email: string; department_id: string };
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: Record<string, never>;
        Update: {
          full_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_department_id_fkey';
            columns: ['department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
        ];
      };
      equipment: {
        Row: Equipment;
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: 'equipment_department_id_fkey';
            columns: ['department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
        ];
      };
      requests: {
        Row: EquipmentRequest;
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: 'requests_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'requests_requester_department_id_fkey';
            columns: ['requester_department_id'];
            isOneToOne: false;
            referencedRelation: 'departments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'requests_equipment_id_fkey';
            columns: ['equipment_id'];
            isOneToOne: false;
            referencedRelation: 'equipment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'requests_reviewed_by_fkey';
            columns: ['reviewed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      current_role_name: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      current_user_type: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      my_department_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      is_department_visible_to_me: {
        Args: { dept_id: string };
        Returns: boolean;
      };
      today_ist: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      has_unpaid_fines: {
        Args: { p_user: string };
        Returns: boolean;
      };
      create_request: {
        Args: {
          p_equipment_id: string;
          p_quantity: number;
          p_from_date: string;
          p_days: number;
          p_purpose: string;
        };
        Returns: EquipmentRequest;
      };
      get_availability: {
        Args: {
          p_equipment_id: string;
          p_from: string;
          p_to: string;
        };
        Returns: DayAvailability[];
      };
      find_next_available: {
        Args: {
          p_equipment_id: string;
          p_quantity: number;
          p_days: number;
          p_earliest: string;
        };
        Returns: string | null;
      };
      get_catalog_status: {
        Args: {
          p_equipment_ids: string[];
          p_day?: string | null;
        };
        Returns: CatalogStatusRow[];
      };
      approve_request: {
        Args: { p_request_id: string };
        Returns: EquipmentRequest;
      };
      reject_request: {
        Args: { p_request_id: string; p_reason: string };
        Returns: EquipmentRequest;
      };
      cancel_request: {
        Args: { p_request_id: string };
        Returns: EquipmentRequest;
      };
      issue_request: {
        Args: { p_request_id: string };
        Returns: EquipmentRequest;
      };
      return_request: {
        Args: {
          p_request_id: string;
          p_condition: string;
          p_damage_fine: number;
          p_note: string;
        };
        Returns: EquipmentRequest;
      };
      mark_fine_paid: {
        Args: { p_request_id: string; p_reference: string };
        Returns: EquipmentRequest;
      };
      waive_fine: {
        Args: { p_request_id: string; p_reason: string };
        Returns: EquipmentRequest;
      };
      add_equipment: {
        Args: {
          p_name: string;
          p_code: string;
          p_category: string;
          p_location: string | null;
          p_description: string | null;
          p_total: number;
          p_default_fine: number;
          p_late_fee: number;
          p_is_active: boolean;
          p_image_url?: string | null;
          p_dimensions?: string | null;
        };
        Returns: Equipment;
      };
      update_equipment: {
        Args: {
          p_equipment_id: string;
          p_name: string;
          p_code: string;
          p_category: string;
          p_location: string | null;
          p_description: string | null;
          p_total: number;
          p_default_fine: number;
          p_late_fee: number;
          p_is_active: boolean;
          p_image_url?: string | null;
          p_dimensions?: string | null;
        };
        Returns: Equipment;
      };
      set_equipment_active: {
        Args: { p_equipment_id: string; p_is_active: boolean };
        Returns: Equipment;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
