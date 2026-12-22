import type {
  AppointmentStatus,
  CoverageType,
  ProcedureCode,
  VisitSource,
  VisitStatus,
} from '../types/clinic';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  ownerIdMax: 128,
  hnMax: 32,
  patientNameMax: 120,
  phoneMax: 25,
  diagnosisMax: 200,
  practitionerMax: 100,
  hisDepartmentMax: 100,
  notesMax: 1000,
  sourceNameMax: 150,
  clinicNameMax: 120,
  linkedVisitIdMax: 128,
  proceduresMin: 1,
  proceduresMax: 10,
  procedureItemMax: 80,
  keywordsMin: 1,
  keywordsMax: 20,
  feeMin: 0,
  feeMax: 1000000,
  timeMax: 30,
} as const;

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_REGEX = /^\d{2}:\d{2}$/;
export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function normalizeTimeText(raw: string): string {
  const trimmed = clampString(raw, FIELD_LIMITS.timeMax);
  if (!trimmed) return '';
  const sepMatch = trimmed.match(/^(\d{1,2})[.:](\d{2})$/);
  if (sepMatch) {
    const hh = Number(sepMatch[1]);
    const mm = Number(sepMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  const compactMatch = trimmed.match(/^(\d{2})(\d{2})$/);
  if (compactMatch) {
    const hh = Number(compactMatch[1]);
    const mm = Number(compactMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  return trimmed;
}

export const VALID_COVERAGES: CoverageType[] = [
  'UC',
  'SSS',
  'CSMBS',
  'LGO',
  'SELF_PAY',
  'OTHER',
];

export function sanitizeProcedureList(list: ProcedureCode[]): ProcedureCode[] {
  return Array.from(
    new Set(
      list
        .map((item) => clampString(String(item ?? ''), FIELD_LIMITS.procedureItemMax))
        .filter(Boolean),
    ),
  ).slice(0, FIELD_LIMITS.proceduresMax);
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

export interface VisitInput {
  hn: string;
  patientName: string;
  phone: string;
  visitDate: string;
  visitTime: string;
  coverageType: CoverageType;
  procedures: ProcedureCode[];
  diagnosis: string;
  practitioner: string;
  feeAmount: number;
  status: VisitStatus;
  source: VisitSource;
  hisDepartment: string;
  notes: string;
}

export function validateAndSanitizeVisit(input: VisitInput): {
  valid: boolean;
  error?: string;
  sanitized?: VisitInput;
} {
  const hn = clampString(input.hn, FIELD_LIMITS.hnMax);
  const patientName = clampString(input.patientName, FIELD_LIMITS.patientNameMax);
  const phone = clampString(input.phone, FIELD_LIMITS.phoneMax);
  const diagnosis = clampString(input.diagnosis, FIELD_LIMITS.diagnosisMax);
  const practitioner = clampString(input.practitioner, FIELD_LIMITS.practitionerMax);
  const hisDepartment = clampString(input.hisDepartment, FIELD_LIMITS.hisDepartmentMax);
  const notes = clampString(input.notes, FIELD_LIMITS.notesMax);
  const procedures = sanitizeProcedureList(input.procedures);

  const visitDate = input.visitDate.trim();
  const visitTime = normalizeTimeText(input.visitTime);

  if (visitDate && !DATE_REGEX.test(visitDate)) {
    return { valid: false, error: 'รูปแบบวันที่ไม่ถูกต้อง' };
  }
  if (!VALID_COVERAGES.includes(input.coverageType)) {
    return { valid: false, error: 'ประเภทสิทธิการรักษาไม่ถูกต้อง' };
  }

  const numericFee = Number.isFinite(input.feeAmount)
    ? Math.min(FIELD_LIMITS.feeMax, Math.max(FIELD_LIMITS.feeMin, Math.round(input.feeAmount * 100) / 100))
    : 0;

  return {
    valid: true,
    sanitized: {
      hn,
      patientName,
      phone,
      visitDate,
      visitTime,
      coverageType: input.coverageType,
      procedures,
      diagnosis,
      practitioner,
      feeAmount: numericFee,
      status: input.status,
      source: input.source,
      hisDepartment,
      notes,
    },
  };
}

export interface AppointmentInput {
  hn: string;
  patientName: string;
  phone: string;
  appointmentDate: string;
  appointmentTime: string;
  coverageType: CoverageType;
  procedures: ProcedureCode[];
  practitioner: string;
  status: AppointmentStatus;
  notes: string;
  linkedVisitId: string;
}

export function validateAndSanitizeAppointment(input: AppointmentInput): {
  valid: boolean;
  error?: string;
  sanitized?: AppointmentInput;
} {
  const hn = clampString(input.hn, FIELD_LIMITS.hnMax);
  const patientName = clampString(input.patientName, FIELD_LIMITS.patientNameMax);
  const phone = clampString(input.phone, FIELD_LIMITS.phoneMax);
  const practitioner = clampString(input.practitioner, FIELD_LIMITS.practitionerMax);
  const notes = clampString(input.notes, FIELD_LIMITS.notesMax);
  const linkedVisitId = input.linkedVisitId.trim();
  const procedures = sanitizeProcedureList(input.procedures);
  const appointmentDate = input.appointmentDate.trim();
  const appointmentTime = normalizeTimeText(input.appointmentTime);

  if (appointmentDate && !DATE_REGEX.test(appointmentDate)) {
    return { valid: false, error: 'รูปแบบวันที่นัดหมายไม่ถูกต้อง' };
  }
  if (!VALID_COVERAGES.includes(input.coverageType)) {
    return { valid: false, error: 'ประเภทสิทธิการรักษาไม่ถูกต้อง' };
  }
  if (linkedVisitId && (!ID_REGEX.test(linkedVisitId) || linkedVisitId.length > FIELD_LIMITS.linkedVisitIdMax)) {
    return { valid: false, error: 'รหัสการรับบริการเชื่อมโยงไม่ถูกต้อง' };
  }

  return {
    valid: true,
    sanitized: {
      hn,
      patientName,
      phone,
      appointmentDate,
      appointmentTime,
      coverageType: input.coverageType,
      procedures,
      practitioner,
      status: input.status,
      notes,
      linkedVisitId,
    },
  };
}
