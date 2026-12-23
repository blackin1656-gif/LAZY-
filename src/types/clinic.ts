import type { Timestamp } from 'firebase/firestore';

export type CoverageType = 'UC' | 'SSS' | 'CSMBS' | 'LGO' | 'SELF_PAY' | 'OTHER';

export type StandardProcedureCode =
  | 'MASSAGE'
  | 'COMPRESS'
  | 'STEAM'
  | 'POSTPARTUM'
  | 'POULTICE'
  | 'HERBAL_MED';

export type ProcedureCode = string;

export type VisitStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled';

export type VisitSource = 'manual' | 'his_import' | 'appointment';

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'arrived' | 'missed' | 'cancelled';

export interface VisitRecord {
  id: string;
  ownerId: string;
  hn: string;
  patientName: string;
  phone: string;
  visitDate: string; // YYYY-MM-DD
  visitTime: string; // HH:mm
  coverageType: CoverageType;
  procedures: ProcedureCode[];
  diagnosis: string;
  practitioner: string;
  feeAmount: number;
  status: VisitStatus;
  source: VisitSource;
  hisDepartment: string;
  notes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppointmentRecord {
  id: string;
  ownerId: string;
  hn: string;
  patientName: string;
  phone: string;
  appointmentDate: string; // YYYY-MM-DD
  appointmentTime: string; // HH:mm
  coverageType: CoverageType;
  procedures: ProcedureCode[];
  practitioner: string;
  status: AppointmentStatus;
  notes: string;
  linkedVisitId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HisImportLog {
  id: string;
  ownerId: string;
  sourceName: string;
  totalRows: number;
  ttmMatchedRows: number;
  importedCount: number;
  skippedDuplicates: number;
  createdAt?: Timestamp;
}

export interface ClinicSettings {
  ownerId: string;
  clinicName: string;
  defaultPractitioner: string;
  practitioners?: string[];
  departmentKeywords: string[];
  seededSampleData: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClosedAppointmentDate {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  reason: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RawHisRow {
  rowId: string;
  hn: string;
  patientName: string;
  phone: string;
  visitDate: string;
  visitTime: string;
  department: string;
  coverageRaw: string;
  coverageType: CoverageType;
  procedureRaw: string;
  procedures: ProcedureCode[];
  diagnosis: string;
  practitioner: string;
  feeAmount: number;
  isTtmMatched: boolean;
  matchReason: string;
  isDuplicate: boolean;
}

export type ActiveTab = 'visits' | 'appointments' | 'his_import' | 'history' | 'reports';

export const COVERAGE_OPTIONS: { code: CoverageType; label: string; shortLabel: string }[] = [
  { code: 'UC', label: 'สิทธิบัตรทอง (สปสช. / UC)', shortLabel: 'บัตรทอง (UC)' },
  { code: 'CSMBS', label: 'สิทธิข้าราชการ / รัฐวิสาหกิจ', shortLabel: 'ข้าราชการ' },
  { code: 'SSS', label: 'สิทธิประกันสังคม (SSS)', shortLabel: 'ประกันสังคม' },
  { code: 'LGO', label: 'สิทธิ อปท. (ท้องถิ่น)', shortLabel: 'อปท.' },
  { code: 'SELF_PAY', label: 'ชำระเงินเอง', shortLabel: 'ชำระเงินเอง' },
  { code: 'OTHER', label: 'สิทธิอื่นๆ / พรบ. / ต่างด้าว', shortLabel: 'อื่นๆ' },
];

export interface ProcedureOption {
  code: ProcedureCode;
  hisCode: string;
  label: string;
  shortLabel: string;
  defaultFee: number;
  isCustom?: boolean;
}

export const PROCEDURE_OPTIONS: ProcedureOption[] = [
  { code: 'MASSAGE', hisCode: '9007810', label: 'นวดไทยเพื่อการรักษา', shortLabel: 'นวดไทยรักษา', defaultFee: 250 },
  { code: 'COMPRESS', hisCode: '9007811', label: 'ประคบสมุนไพร', shortLabel: 'ประคบสมุนไพร', defaultFee: 150 },
  { code: 'STEAM', hisCode: '9007812', label: 'อบไอน้ำสมุนไพร', shortLabel: 'อบสมุนไพร', defaultFee: 120 },
  { code: 'POSTPARTUM', hisCode: '9007813', label: 'ทับหม้อเกลือ / ดูแลมารดาหลังคลอด', shortLabel: 'ทับหม้อเกลือ', defaultFee: 450 },
  { code: 'POULTICE', hisCode: '9007814', label: 'พอกยาสมุนไพร (เข่า / ข้อ / ตา)', shortLabel: 'พอกยาสมุนไพร', defaultFee: 180 },
  { code: 'HERBAL_MED', hisCode: '9007800', label: 'ตรวจวินิจฉัยและจ่ายยาสมุนไพร', shortLabel: 'จ่ายยาสมุนไพร', defaultFee: 100 },
];

const LEGACY_PROCEDURE_LABELS: Record<string, { label: string; shortLabel: string }> = {
  MOXIBUSTION: { label: 'เผายาสมุนไพร', shortLabel: 'เผายาสมุนไพร' },
  OIL_FOOT_SOAK: { label: 'กักน้ำมัน / แช่เท้าสมุนไพร', shortLabel: 'กักน้ำมัน/แช่เท้า' },
};

export const VISIT_STATUS_LABELS: Record<VisitStatus, { label: string; textClass: string }> = {
  waiting: { label: 'รอรับบริการ', textClass: 'text-amber-700 dark:text-amber-400' },
  in_progress: { label: 'กำลังทำหัตถการ', textClass: 'text-[var(--accent-text)]' },
  completed: { label: 'เสร็จสิ้น', textClass: 'text-emerald-700 dark:text-emerald-400' },
  cancelled: { label: 'ยกเลิก', textClass: 'text-rose-700 dark:text-rose-400' },
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, { label: string; textClass: string }> = {
  scheduled: { label: 'นัดหมายแล้ว', textClass: 'text-[var(--ink-muted)]' },
  confirmed: { label: 'ยืนยันนัดแล้ว', textClass: 'text-[var(--accent-text)]' },
  arrived: { label: 'มาตามนัดแล้ว', textClass: 'text-emerald-700 dark:text-emerald-400' },
  missed: { label: 'ผิดนัด', textClass: 'text-amber-700 dark:text-amber-400' },
  cancelled: { label: 'ยกเลิกนัด', textClass: 'text-rose-700 dark:text-rose-400' },
};

export const SOURCE_LABELS: Record<VisitSource, string> = {
  manual: 'บันทึกตรง',
  his_import: 'ดึงจากระบบ HIS',
  appointment: 'จากตารางนัด',
};

export const DEFAULT_HIS_KEYWORDS: string[] = [
  'แพทย์แผนไทย',
  'แผนไทย',
  'คลินิกแผนไทย',
  'กลุ่มงานแพทย์แผนไทย',
  'TTM',
  'Thai Traditional',
  'นวดไทย',
  'สมุนไพร',
  '014',
];

export const DEFAULT_TTM_PRACTITIONER = 'ขวัญจุฑา พุดซ้อน';

export function getCoverageLabel(code: CoverageType, short = false): string {
  const found = COVERAGE_OPTIONS.find((item) => item.code === code);
  return found ? (short ? found.shortLabel : found.label) : code;
}

export function getProcedureLabel(code: ProcedureCode, short = false): string {
  const found = PROCEDURE_OPTIONS.find((item) => item.code === code);
  if (found) return short ? found.shortLabel : found.label;
  const legacy = LEGACY_PROCEDURE_LABELS[code];
  if (legacy) return short ? legacy.shortLabel : legacy.label;
  return code;
}

export function isStandardProcedure(code: ProcedureCode): boolean {
  return PROCEDURE_OPTIONS.some((item) => item.code === code);
}

export function collectAllProcedureEntries(visits: VisitRecord[]): ProcedureOption[] {
  const standardCodes = new Set(PROCEDURE_OPTIONS.map((p) => p.code));
  const customCodes = new Set<string>();
  for (const v of visits) {
    if (v.status === 'cancelled') continue;
    for (const p of v.procedures) {
      if (!standardCodes.has(p) && p.trim()) {
        customCodes.add(p);
      }
    }
  }
  const customEntries: ProcedureOption[] = Array.from(customCodes).map((code) => ({
    code,
    hisCode: 'กำหนดเอง',
    label: getProcedureLabel(code),
    shortLabel: getProcedureLabel(code, true),
    defaultFee: 0,
    isCustom: true,
  }));
  return [...PROCEDURE_OPTIONS, ...customEntries];
}
