export const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

const THAI_WEEKDAYS = [
  'อาทิตย์',
  'จันทร์',
  'อังคาร',
  'พุธ',
  'พฤหัสบดี',
  'ศุกร์',
  'เสาร์',
];

export const THAI_SHORT_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeHHmm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getCurrentMonthKey(): string {
  return getTodayISO().slice(0, 7);
}

export function shiftDateISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return getTodayISO();
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return getCurrentMonthKey();
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export interface CalendarCell {
  isoDate: string;
  day: number;
  inMonth: boolean;
}

export function buildMonthCalendarCells(monthKey: string): CalendarCell[] {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return [];
  const firstDayOfMonth = new Date(y, m - 1, 1);
  const startWeekday = firstDayOfMonth.getDay(); // 0 = Sunday
  const daysInMonth = new Date(y, m, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(y, m - 1, 1 - startWeekday + i);
    const isoDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    cells.push({
      isoDate,
      day: dt.getDate(),
      inMonth: dt.getMonth() === m - 1 && dt.getFullYear() === y,
    });
  }
  return cells;
}

export function formatThaiDate(isoDate: string): string {
  if (!isoDate) return 'ไม่ระบุวันที่';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const monthLabel = THAI_SHORT_MONTHS[m - 1] ?? '';
  return `${d} ${monthLabel} ${y + 543}`;
}

export function formatThaiDateFull(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const weekday = THAI_WEEKDAYS[dt.getDay()] ?? '';
  const monthLabel = THAI_MONTHS[m - 1] ?? '';
  return `วัน${weekday}ที่ ${d} ${monthLabel} พ.ศ. ${y + 543}`;
}

export function formatThaiMonthYear(monthKey: string): string {
  const parts = monthKey.split('-').map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return monthKey;
  const [y, m] = parts;
  const monthLabel = THAI_MONTHS[m - 1] ?? '';
  return `${monthLabel} ${y + 543}`;
}

export function formatCurrencyTHB(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function shiftYearsISO(isoDate: string, deltaYears: number): string {
  const base = isValidISODate(isoDate) ? isoDate : getTodayISO();
  const [y, m, d] = base.split('-').map(Number);
  const targetYear = y + deltaYears;
  const maxDayInMonth = new Date(targetYear, m, 0).getDate();
  const clampedDay = Math.min(d, maxDayInMonth);
  return `${targetYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Thai government fiscal year runs from 1 October (CE - 1) to 30 September (CE).
 * Returns the CE year corresponding to the fiscal year (e.g. 2026-10-01 -> 2027, i.e., พ.ศ. 2570).
 */
export function getThaiFiscalYearCE(isoDate: string): number | null {
  if (!isValidISODate(isoDate)) return null;
  const [y, m] = isoDate.split('-').map(Number);
  return m >= 10 ? y + 1 : y;
}

export interface ThaiFiscalYearRange {
  fyCE: number;
  fyBE: number;
  startISO: string;
  endISO: string;
  rangeLabelThai: string;
}

export function getThaiFiscalYearRange(fyCE: number): ThaiFiscalYearRange {
  const startYearCE = fyCE - 1;
  const fyBE = fyCE + 543;
  const startISO = `${startYearCE}-10-01`;
  const endISO = `${fyCE}-09-30`;
  return {
    fyCE,
    fyBE,
    startISO,
    endISO,
    rangeLabelThai: `1 ต.ค. ${startYearCE + 543} – 30 ก.ย. ${fyBE}`,
  };
}

/**
 * Normalizes appointment time strings such as "9:30", "09:30", "09.30 น." to "09.30"
 * so duplicate time-slot lock detection works reliably across formats.
 */
export function normalizeAppointmentTimeKey(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\s*น\.?\s*$/u, '')
    .replace(/:/g, '.')
    .replace(/\s+/g, '');
  if (!cleaned) return '';
  const match = /^(\d{1,2})\.(\d{2})$/.exec(cleaned);
  if (match) {
    return `${match[1].padStart(2, '0')}.${match[2]}`;
  }
  return cleaned.toLowerCase();
}


