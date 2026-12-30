import type { ReactNode } from 'react';
import type { EquipmentCategory, FineStatus, RequestStatus, ReturnCondition, UserRole, UserType } from '../../types/database';

type BadgeVariant = 'blue' | 'amber' | 'green' | 'red' | 'slate' | 'purple';

const variantClasses: Record<BadgeVariant, string> = {
  blue: 'bg-brand-50 text-brand-800 border-brand-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  red: 'bg-red-50 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  purple: 'bg-indigo-50 text-indigo-800 border-indigo-200',
};

export function Badge({
  children,
  variant = 'slate',
  className = '',
}: {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

const statusConfig: Record<RequestStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: 'Pending', variant: 'amber' },
  approved: { label: 'Approved', variant: 'green' },
  rejected: { label: 'Rejected', variant: 'red' },
  cancelled: { label: 'Cancelled', variant: 'slate' },
  issued: { label: 'Issued', variant: 'purple' },
  returned: { label: 'Returned', variant: 'blue' },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const cfg = statusConfig[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const fineStatusConfig: Record<FineStatus, { label: string; variant: BadgeVariant }> = {
  none: { label: 'No fine', variant: 'slate' },
  unpaid: { label: 'Unpaid', variant: 'red' },
  paid: { label: 'Paid', variant: 'green' },
  waived: { label: 'Waived', variant: 'blue' },
};

export function FineStatusBadge({ status }: { status: FineStatus }) {
  const cfg = fineStatusConfig[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ConditionBadge({ condition }: { condition: ReturnCondition | null }) {
  if (!condition) return null;
  const map: Record<ReturnCondition, { label: string; variant: BadgeVariant }> = {
    good: { label: 'Good', variant: 'green' },
    damaged: { label: 'Damaged', variant: 'amber' },
    lost: { label: 'Lost', variant: 'red' },
  };
  const cfg = map[condition];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function RoleBadge({ role, userType }: { role: UserRole; userType?: UserType | null }) {
  if (role === 'department') {
    return <Badge variant="purple">Department Admin</Badge>;
  }
  if (userType === 'staff') {
    return <Badge variant="blue">Staff</Badge>;
  }
  return <Badge variant="blue">Student</Badge>;
}

export const EQUIPMENT_CATEGORIES: { value: EquipmentCategory; label: string }[] = [
  { value: 'projector', label: 'Projector' },
  { value: 'speaker', label: 'Speaker' },
  { value: 'microphone', label: 'Microphone' },
  { value: 'laptop', label: 'Laptop' },
  { value: 'camera', label: 'Camera' },
  { value: 'printer', label: 'Printer' },
  { value: 'whiteboard', label: 'Whiteboard' },
  { value: 'room', label: 'Room' },
  { value: 'instrument', label: 'Instrument' },
  { value: 'other', label: 'Other' },
];

const categoryLabels: Record<EquipmentCategory, string> = {
  projector: 'Projector',
  speaker: 'Speaker',
  microphone: 'Microphone',
  laptop: 'Laptop',
  camera: 'Camera',
  printer: 'Printer',
  whiteboard: 'Whiteboard',
  room: 'Room',
  instrument: 'Instrument',
  other: 'Other',
};

export function getEquipmentCategoryLabel(category: EquipmentCategory): string {
  return categoryLabels[category] ?? category;
}

export function EquipmentCategoryBadge({ category }: { category: EquipmentCategory }) {
  return <Badge variant="slate">{getEquipmentCategoryLabel(category)}</Badge>;
}
