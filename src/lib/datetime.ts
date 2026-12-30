const IST_TIMEZONE = 'Asia/Kolkata';

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const dateOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const timeOnlyFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const isoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

function normalizeMeridiem(value: string): string {
  return value.replace(/\bam\b/gi, 'AM').replace(/\bpm\b/gi, 'PM');
}

/**
 * Formats an ISO timestamptz as e.g. "30 Dec 2026, 10:30 AM IST".
 */
export function formatDateTimeIST(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return `${normalizeMeridiem(dateTimeFormatter.format(date))} IST`;
}

/**
 * Formats an ISO timestamptz time portion as e.g. "10:30 AM IST".
 */
export function formatTimeIST(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Invalid time';
  return `${normalizeMeridiem(timeOnlyFormatter.format(date))} IST`;
}

/**
 * Formats a DATE string (YYYY-MM-DD) or ISO timestamp as "30 Dec 2026".
 */
export function formatDateIST(dateOrIso: string | null | undefined): string {
  if (!dateOrIso) return '—';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)
    ? new Date(`${dateOrIso}T00:00:00+05:30`)
    : new Date(dateOrIso);
  if (Number.isNaN(parsed.getTime())) return 'Invalid date';
  return dateOnlyFormatter.format(parsed);
}

/**
 * Returns today's calendar date in IST formatted as YYYY-MM-DD.
 */
export function getTodayDateIST(): string {
  return isoDateFormatter.format(new Date());
}

/**
 * Adds N calendar days to a YYYY-MM-DD string and returns YYYY-MM-DD.
 */
export function addDaysToDateKey(dateStr: string, days: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2] + days);
  const d = new Date(utc);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns difference in whole days (dateA - dateB) for YYYY-MM-DD strings.
 */
export function diffDaysDateKey(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
}

/**
 * Formats an INR monetary amount, e.g. "₹8,000".
 */
export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return inrFormatter.format(num);
}
