import { Timestamp } from 'firebase/firestore';
import type {
  AppointmentRecord,
  ClinicSettings,
  ClosedAppointmentDate,
  HisImportLog,
  RawHisRow,
  VisitRecord,
} from '../types/clinic';
import { DEFAULT_HIS_KEYWORDS, DEFAULT_TTM_PRACTITIONER } from '../types/clinic';
import {
  formatThaiDate,
  getThaiFiscalYearCE,
  getThaiFiscalYearRange,
  getTodayISO,
  isValidISODate,
  shiftDateISO,
  shiftYearsISO,
} from './dateUtils';
import {
  clampString,
  FIELD_LIMITS,
  sanitizeId,
  validateAndSanitizeAppointment,
  validateAndSanitizeVisit,
  type AppointmentInput,
  type VisitInput,
} from './validation';

export const LOCAL_OWNER_ID = 'local-clinic-admin';
export const DEFAULT_CLINIC_NAME = 'LAZY แพทย์แผนไทย';
export const LOCAL_STORAGE_KEY = 'lazy_ttm_clinic_store_v1';

export interface LocalClinicState {
  visits: VisitRecord[];
  appointments: AppointmentRecord[];
  closedDates: ClosedAppointmentDate[];
  importLogs: HisImportLog[];
  settings: ClinicSettings;
}

interface SerializedVisit extends Omit<VisitRecord, 'createdAt' | 'updatedAt'> {
  createdAtMs?: number;
  updatedAtMs?: number;
}

interface SerializedAppointment extends Omit<AppointmentRecord, 'createdAt' | 'updatedAt'> {
  createdAtMs?: number;
  updatedAtMs?: number;
}

interface SerializedClosedDate extends Omit<ClosedAppointmentDate, 'createdAt' | 'updatedAt'> {
  createdAtMs?: number;
  updatedAtMs?: number;
}

interface SerializedHisImportLog extends Omit<HisImportLog, 'createdAt'> {
  createdAtMs?: number;
}

interface SerializedSettings extends Omit<ClinicSettings, 'createdAt' | 'updatedAt'> {
  createdAtMs?: number;
  updatedAtMs?: number;
}

interface SerializedClinicStore {
  version: number;
  exportedAt?: string;
  visits: SerializedVisit[];
  appointments: SerializedAppointment[];
  closedDates: SerializedClosedDate[];
  importLogs: SerializedHisImportLog[];
  settings: SerializedSettings;
}

function nowTimestamp(): Timestamp {
  return Timestamp.fromMillis(Date.now());
}

function toTimestamp(ms?: number): Timestamp {
  if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
    return Timestamp.fromMillis(ms);
  }
  return nowTimestamp();
}

function createDefaultSettings(): ClinicSettings {
  const now = nowTimestamp();
  return {
    ownerId: LOCAL_OWNER_ID,
    clinicName: DEFAULT_CLINIC_NAME,
    defaultPractitioner: DEFAULT_TTM_PRACTITIONER,
    practitioners: [DEFAULT_TTM_PRACTITIONER],
    departmentKeywords: [...DEFAULT_HIS_KEYWORDS],
    seededSampleData: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyLocalClinicState(): LocalClinicState {
  return {
    visits: [],
    appointments: [],
    closedDates: [],
    importLogs: [],
    settings: createDefaultSettings(),
  };
}

function serializeState(state: LocalClinicState): SerializedClinicStore {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    visits: state.visits.map(({ createdAt, updatedAt, ...rest }) => ({
      ...rest,
      createdAtMs: createdAt?.toMillis(),
      updatedAtMs: updatedAt?.toMillis(),
    })),
    appointments: state.appointments.map(({ createdAt, updatedAt, ...rest }) => ({
      ...rest,
      createdAtMs: createdAt?.toMillis(),
      updatedAtMs: updatedAt?.toMillis(),
    })),
    closedDates: state.closedDates.map(({ createdAt, updatedAt, ...rest }) => ({
      ...rest,
      createdAtMs: createdAt?.toMillis(),
      updatedAtMs: updatedAt?.toMillis(),
    })),
    importLogs: state.importLogs.map(({ createdAt, ...rest }) => ({
      ...rest,
      createdAtMs: createdAt?.toMillis(),
    })),
    settings: {
      ownerId: state.settings.ownerId || LOCAL_OWNER_ID,
      clinicName: state.settings.clinicName || DEFAULT_CLINIC_NAME,
      defaultPractitioner: state.settings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER,
      practitioners:
        Array.isArray(state.settings.practitioners) && state.settings.practitioners.length > 0
          ? state.settings.practitioners
          : [state.settings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER],
      departmentKeywords:
        state.settings.departmentKeywords?.length > 0
          ? state.settings.departmentKeywords
          : [...DEFAULT_HIS_KEYWORDS],
      seededSampleData: Boolean(state.settings.seededSampleData),
      createdAtMs: state.settings.createdAt?.toMillis(),
      updatedAtMs: state.settings.updatedAt?.toMillis(),
    },
  };
}

function hydrateState(parsed: Partial<SerializedClinicStore>): LocalClinicState {
  const visits: VisitRecord[] = Array.isArray(parsed.visits)
    ? parsed.visits
        .filter((v): v is SerializedVisit => Boolean(v && typeof v === 'object' && v.id))
        .map(({ createdAtMs, updatedAtMs, ...rest }) => ({
          ...rest,
          ownerId: rest.ownerId || LOCAL_OWNER_ID,
          procedures: Array.isArray(rest.procedures) ? rest.procedures : [],
          createdAt: toTimestamp(createdAtMs),
          updatedAt: toTimestamp(updatedAtMs),
        }))
    : [];

  const appointments: AppointmentRecord[] = Array.isArray(parsed.appointments)
    ? parsed.appointments
        .filter((a): a is SerializedAppointment => Boolean(a && typeof a === 'object' && a.id))
        .map(({ createdAtMs, updatedAtMs, ...rest }) => ({
          ...rest,
          ownerId: rest.ownerId || LOCAL_OWNER_ID,
          procedures: Array.isArray(rest.procedures) ? rest.procedures : [],
          createdAt: toTimestamp(createdAtMs),
          updatedAt: toTimestamp(updatedAtMs),
        }))
    : [];

  const closedDates: ClosedAppointmentDate[] = Array.isArray(parsed.closedDates)
    ? parsed.closedDates
        .filter(
          (c): c is SerializedClosedDate =>
            Boolean(c && typeof c === 'object' && c.id && typeof c.date === 'string'),
        )
        .map(({ createdAtMs, updatedAtMs, ...rest }) => ({
          ...rest,
          ownerId: rest.ownerId || LOCAL_OWNER_ID,
          createdAt: toTimestamp(createdAtMs),
          updatedAt: toTimestamp(updatedAtMs),
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

  const importLogs: HisImportLog[] = Array.isArray(parsed.importLogs)
    ? parsed.importLogs
        .filter((l): l is SerializedHisImportLog => Boolean(l && typeof l === 'object' && l.id))
        .map(({ createdAtMs, ...rest }) => ({
          ...rest,
          ownerId: rest.ownerId || LOCAL_OWNER_ID,
          createdAt: toTimestamp(createdAtMs),
        }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))
    : [];

  const rawSettings = parsed.settings;
  const fallbackSettings = createDefaultSettings();
  const settings: ClinicSettings =
    rawSettings && typeof rawSettings === 'object'
      ? {
          ownerId: rawSettings.ownerId || LOCAL_OWNER_ID,
          clinicName:
            !rawSettings.clinicName || rawSettings.clinicName === 'กลุ่มงานแพทย์แผนไทย ปราณเวช'
              ? DEFAULT_CLINIC_NAME
              : rawSettings.clinicName,
          defaultPractitioner: rawSettings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER,
          practitioners:
            Array.isArray(rawSettings.practitioners) && rawSettings.practitioners.length > 0
              ? Array.from(
                  new Set(
                    rawSettings.practitioners
                      .map((p) => (typeof p === 'string' ? p.trim() : ''))
                      .filter(Boolean),
                  ),
                )
              : [rawSettings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER],
          departmentKeywords:
            Array.isArray(rawSettings.departmentKeywords) && rawSettings.departmentKeywords.length > 0
              ? rawSettings.departmentKeywords
              : [...DEFAULT_HIS_KEYWORDS],
          seededSampleData: Boolean(rawSettings.seededSampleData),
          createdAt: toTimestamp(rawSettings.createdAtMs),
          updatedAt: toTimestamp(rawSettings.updatedAtMs),
        }
      : fallbackSettings;

  return {
    visits,
    appointments,
    closedDates,
    importLogs,
    settings,
  };
}

export function loadLocalClinicState(): LocalClinicState {
  if (typeof window === 'undefined') return createEmptyLocalClinicState();
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createEmptyLocalClinicState();
    const parsed = JSON.parse(raw) as Partial<SerializedClinicStore>;
    return hydrateState(parsed);
  } catch {
    return createEmptyLocalClinicState();
  }
}

export function saveLocalClinicState(state: LocalClinicState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(serializeState(state)));
  } catch (err) {
    console.error('Failed to persist local clinic data:', err);
  }
}

export function exportLocalClinicBackupJson(state: LocalClinicState): string {
  return JSON.stringify(serializeState(state), null, 2);
}

export function parseLocalClinicBackupJson(rawText: string): LocalClinicState {
  const parsed = JSON.parse(rawText) as Partial<SerializedClinicStore>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (!Array.isArray(parsed.visits) && !Array.isArray(parsed.appointments))
  ) {
    throw new Error('ไฟล์สำรองข้อมูลไม่ถูกต้อง กรุณาเลือกไฟล์ JSON ที่ส่งออกจากระบบ LAZY');
  }
  return hydrateState(parsed);
}

export function buildLocalClosedDateDocId(dateISO: string): string {
  return `${LOCAL_OWNER_ID}_${dateISO}`;
}

export function createLocalVisit(
  state: LocalClinicState,
  input: VisitInput,
): { nextState: LocalClinicState; visitId: string } {
  const check = validateAndSanitizeVisit(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลผู้รับบริการไม่ถูกต้อง');
  }
  const visitId = sanitizeId('visit');
  const now = nowTimestamp();
  const record: VisitRecord = {
    id: visitId,
    ownerId: LOCAL_OWNER_ID,
    ...check.sanitized,
    createdAt: now,
    updatedAt: now,
  };
  return {
    visitId,
    nextState: {
      ...state,
      visits: [record, ...state.visits],
    },
  };
}

export function updateLocalVisit(
  state: LocalClinicState,
  visitId: string,
  input: Omit<VisitInput, 'source'>,
): LocalClinicState {
  const check = validateAndSanitizeVisit({ ...input, source: 'manual' });
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลผู้รับบริการไม่ถูกต้อง');
  }
  const { source: _ignored, ...updatable } = check.sanitized;
  const now = nowTimestamp();
  return {
    ...state,
    visits: state.visits.map((v) =>
      v.id === visitId
        ? {
            ...v,
            ...updatable,
            updatedAt: now,
          }
        : v,
    ),
  };
}

export function deleteLocalVisit(state: LocalClinicState, visitId: string): LocalClinicState {
  return {
    ...state,
    visits: state.visits.filter((v) => v.id !== visitId),
  };
}

export function createLocalAppointment(
  state: LocalClinicState,
  input: AppointmentInput,
): { nextState: LocalClinicState; appointmentId: string } {
  const check = validateAndSanitizeAppointment(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลนัดหมายไม่ถูกต้อง');
  }
  const appointmentId = sanitizeId('appt');
  const now = nowTimestamp();
  const record: AppointmentRecord = {
    id: appointmentId,
    ownerId: LOCAL_OWNER_ID,
    ...check.sanitized,
    createdAt: now,
    updatedAt: now,
  };
  return {
    appointmentId,
    nextState: {
      ...state,
      appointments: [record, ...state.appointments],
    },
  };
}

export function updateLocalAppointment(
  state: LocalClinicState,
  appointmentId: string,
  input: AppointmentInput,
): LocalClinicState {
  const check = validateAndSanitizeAppointment(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลนัดหมายไม่ถูกต้อง');
  }
  const now = nowTimestamp();
  return {
    ...state,
    appointments: state.appointments.map((a) =>
      a.id === appointmentId
        ? {
            ...a,
            ...check.sanitized,
            updatedAt: now,
          }
        : a,
    ),
  };
}

export function deleteLocalAppointment(
  state: LocalClinicState,
  appointmentId: string,
): LocalClinicState {
  return {
    ...state,
    appointments: state.appointments.filter((a) => a.id !== appointmentId),
  };
}

export function checkInLocalAppointmentToVisit(
  state: LocalClinicState,
  appt: AppointmentRecord,
  feeAmount: number,
  diagnosis: string,
): { nextState: LocalClinicState; visitId: string } {
  const visitInput: VisitInput = {
    hn: appt.hn,
    patientName: appt.patientName,
    phone: appt.phone,
    visitDate: appt.appointmentDate,
    visitTime: appt.appointmentTime,
    coverageType: appt.coverageType,
    procedures: appt.procedures,
    diagnosis: clampString(diagnosis, FIELD_LIMITS.diagnosisMax),
    practitioner: appt.practitioner,
    feeAmount,
    status: 'waiting',
    source: 'appointment',
    hisDepartment: 'คลินิกแพทย์แผนไทย (นัดหมาย)',
    notes: appt.notes,
  };

  const check = validateAndSanitizeVisit(visitInput);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ไม่สามารถส่งเข้าคิวรับบริการได้');
  }

  const visitId = sanitizeId('visit');
  const now = nowTimestamp();
  const newVisit: VisitRecord = {
    id: visitId,
    ownerId: LOCAL_OWNER_ID,
    ...check.sanitized,
    createdAt: now,
    updatedAt: now,
  };

  return {
    visitId,
    nextState: {
      ...state,
      visits: [newVisit, ...state.visits],
      appointments: state.appointments.map((a) =>
        a.id === appt.id
          ? {
              ...a,
              status: 'arrived',
              linkedVisitId: visitId,
              updatedAt: now,
            }
          : a,
      ),
    },
  };
}

export function saveLocalClosedDates(
  state: LocalClinicState,
  dates: string[],
  reason: string,
): { nextState: LocalClinicState; count: number } {
  const validDates = Array.from(
    new Set(dates.map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  )
    .sort()
    .slice(0, 62);

  if (validDates.length === 0) {
    throw new Error('กรุณาเลือกวันที่ที่ต้องการปิดรับนัดหมายอย่างน้อย 1 วัน');
  }

  const cleanedReason = clampString(reason, 120);
  const now = nowTimestamp();
  const byDate = new Map<string, ClosedAppointmentDate>(
    state.closedDates.map((item) => [item.date, item]),
  );

  for (const dateISO of validDates) {
    const existing = byDate.get(dateISO);
    if (existing) {
      byDate.set(dateISO, {
        ...existing,
        reason: cleanedReason,
        updatedAt: now,
      });
    } else {
      byDate.set(dateISO, {
        id: buildLocalClosedDateDocId(dateISO),
        ownerId: LOCAL_OWNER_ID,
        date: dateISO,
        reason: cleanedReason,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const sorted = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  return {
    count: validDates.length,
    nextState: {
      ...state,
      closedDates: sorted,
    },
  };
}

export function reopenLocalAppointmentDate(
  state: LocalClinicState,
  closedDateId: string,
): LocalClinicState {
  return {
    ...state,
    closedDates: state.closedDates.filter((c) => c.id !== closedDateId),
  };
}

export function importLocalHisRows(
  state: LocalClinicState,
  sourceName: string,
  totalRows: number,
  ttmMatchedRows: number,
  skippedDuplicates: number,
  selectedRows: RawHisRow[],
): { nextState: LocalClinicState; importedCount: number } {
  const now = nowTimestamp();
  const newVisits: VisitRecord[] = [];

  for (const row of selectedRows) {
    const check = validateAndSanitizeVisit({
      hn: row.hn,
      patientName: row.patientName,
      phone: row.phone,
      visitDate: row.visitDate,
      visitTime: row.visitTime,
      coverageType: row.coverageType,
      procedures: row.procedures,
      diagnosis: row.diagnosis,
      practitioner: row.practitioner,
      feeAmount: row.feeAmount,
      status: 'completed',
      source: 'his_import',
      hisDepartment: row.department,
      notes: `ดึงจากระบบผู้ป่วยปกติ (${row.matchReason})`,
    });
    if (!check.valid || !check.sanitized) continue;

    newVisits.push({
      id: sanitizeId('his'),
      ownerId: LOCAL_OWNER_ID,
      ...check.sanitized,
      createdAt: now,
      updatedAt: now,
    });
  }

  const logEntry: HisImportLog = {
    id: sanitizeId('log'),
    ownerId: LOCAL_OWNER_ID,
    sourceName: clampString(sourceName || 'HIS_Import', FIELD_LIMITS.sourceNameMax),
    totalRows: Math.min(100000, Math.max(0, totalRows)),
    ttmMatchedRows: Math.min(100000, Math.max(0, ttmMatchedRows)),
    importedCount: newVisits.length,
    skippedDuplicates: Math.min(100000, Math.max(0, skippedDuplicates)),
    createdAt: now,
  };

  return {
    importedCount: newVisits.length,
    nextState: {
      ...state,
      visits: [...newVisits, ...state.visits],
      importLogs: [logEntry, ...state.importLogs].slice(0, 50),
    },
  };
}

export function saveLocalClinicSettings(
  state: LocalClinicState,
  updates: {
    clinicName: string;
    defaultPractitioner: string;
    practitioners?: string[];
    departmentKeywords: string[];
    seededSampleData: boolean;
  },
): LocalClinicState {
  const clinicName =
    clampString(updates.clinicName, FIELD_LIMITS.clinicNameMax) || DEFAULT_CLINIC_NAME;
  const defaultPractitioner =
    clampString(updates.defaultPractitioner, FIELD_LIMITS.practitionerMax) ||
    DEFAULT_TTM_PRACTITIONER;
  const sourcePractitioners = updates.practitioners ?? state.settings.practitioners ?? [];
  const cleanedPractitioners = Array.from(
    new Set(
      [defaultPractitioner, ...sourcePractitioners]
        .map((p) => clampString(p, FIELD_LIMITS.practitionerMax))
        .filter(Boolean),
    ),
  ).slice(0, 30);
  const cleanedKeywords = Array.from(
    new Set(updates.departmentKeywords.map((k) => k.trim()).filter(Boolean)),
  ).slice(0, FIELD_LIMITS.keywordsMax);
  const departmentKeywords =
    cleanedKeywords.length > 0 ? cleanedKeywords : [...DEFAULT_HIS_KEYWORDS];

  const now = nowTimestamp();
  return {
    ...state,
    settings: {
      ownerId: LOCAL_OWNER_ID,
      clinicName,
      defaultPractitioner,
      practitioners: cleanedPractitioners,
      departmentKeywords,
      seededSampleData: updates.seededSampleData,
      createdAt: state.settings.createdAt ?? now,
      updatedAt: now,
    },
  };
}

export function addLocalClinicPractitioner(
  state: LocalClinicState,
  practitionerName: string,
): LocalClinicState {
  const cleaned = clampString(practitionerName, FIELD_LIMITS.practitionerMax);
  if (!cleaned) return state;
  const existing = state.settings.practitioners ?? [state.settings.defaultPractitioner];
  if (existing.some((p) => p.trim().toLowerCase() === cleaned.toLowerCase())) {
    return state;
  }
  return saveLocalClinicSettings(state, {
    clinicName: state.settings.clinicName,
    defaultPractitioner: state.settings.defaultPractitioner,
    practitioners: [...existing, cleaned],
    departmentKeywords: state.settings.departmentKeywords,
    seededSampleData: Boolean(state.settings.seededSampleData),
  });
}

export function loadLocalSampleClinicData(state: LocalClinicState): LocalClinicState {
  const today = getTodayISO();
  const now = nowTimestamp();

  const sampleVisits: VisitInput[] = [
    {
      hn: 'HN-690101',
      patientName: 'นางสุภาพร วงศ์สุวรรณ',
      phone: '081-452-8891',
      visitDate: today,
      visitTime: '08:30',
      coverageType: 'UC',
      procedures: ['MASSAGE', 'COMPRESS'],
      diagnosis: 'U77.1 ลมปลายปัตคาดสัญญาณหลังและบ่าไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'อาการตึงบ่าลดลง นัดติดตามอาการใน 1 สัปดาห์',
    },
    {
      hn: 'HN-690102',
      patientName: 'นายสมชาย ศรีเจริญ',
      phone: '089-231-7740',
      visitDate: today,
      visitTime: '09:15',
      coverageType: 'CSMBS',
      procedures: ['POULTICE', 'HERBAL_MED'],
      diagnosis: 'U61.1 ลมจับโปงเข่า (ข้อเข่าเสื่อมระยะต้น)',
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      feeAmount: 280,
      status: 'in_progress',
      source: 'his_import',
      hisDepartment: 'คลินิกแพทย์แผนไทย (014)',
      notes: 'พอกยาสมุนไพรเข่าขวา 30 นาที และรับยาเถาวัลย์เปรียง',
    },
    {
      hn: 'HN-690103',
      patientName: 'นางสาวอรอนงค์ ใจมั่น',
      phone: '094-662-1183',
      visitDate: today,
      visitTime: '10:00',
      coverageType: 'SSS',
      procedures: ['POSTPARTUM', 'STEAM'],
      diagnosis: 'Z39.2 ดูแลฟื้นฟูมารดาหลังคลอดครบ 14 วัน',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 570,
      status: 'waiting',
      source: 'appointment',
      hisDepartment: 'คลินิกแพทย์แผนไทย (นัดหมาย)',
      notes: 'โปรแกรมทับหม้อเกลือครั้งที่ 2 จาก 5 ครั้ง',
    },
    {
      hn: 'HN-690104',
      patientName: 'นายประสิทธิ์ ใจสะอาด',
      phone: '086-709-3312',
      visitDate: shiftDateISO(today, -1),
      visitTime: '09:30',
      coverageType: 'LGO',
      procedures: ['MASSAGE', 'แช่เท้าสมุนไพร'],
      diagnosis: 'U56.1 อาการชาปลายมือปลายเท้า',
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'แช่เท้าสมุนไพรอุ่นและนวดกระตุ้นการไหลเวียนโลหิต',
    },
    {
      hn: 'HN-690105',
      patientName: 'นางจันทร์เพ็ญ มณีรัตน์',
      phone: '082-910-4456',
      visitDate: shiftDateISO(today, -2),
      visitTime: '11:00',
      coverageType: 'UC',
      procedures: ['HERBAL_MED', 'สุมยาสมุนไพร'],
      diagnosis: 'U65.2 ท้องอืดแน่นเฟ้อ ธาตุไฟหย่อน',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 300,
      status: 'completed',
      source: 'his_import',
      hisDepartment: 'คลินิกแผนไทย (014)',
      notes: 'เผายาหน้าท้องและจ่ายยาธาตุบรรจบ',
    },
    {
      hn: 'HN-690106',
      patientName: 'นางสาวธิดารัตน์ แก้วใส',
      phone: '090-518-2204',
      visitDate: shiftDateISO(today, -4),
      visitTime: '13:30',
      coverageType: 'SELF_PAY',
      procedures: ['MASSAGE', 'COMPRESS', 'STEAM'],
      diagnosis: 'M79.1 ออฟฟิศซินโดรม ปวดตึงคอ บ่า ไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 520,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'แนะนำท่าฤๅษีดัดตนบริหารต้นคอที่บ้าน',
    },
    {
      hn: 'HN-690101',
      patientName: 'นางสุภาพร วงศ์สุวรรณ',
      phone: '081-452-8891',
      visitDate: shiftDateISO(today, -7),
      visitTime: '08:45',
      coverageType: 'UC',
      procedures: ['MASSAGE', 'COMPRESS'],
      diagnosis: 'U77.1 ลมปลายปัตคาดสัญญาณหลังและบ่าไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'มารับบริการครั้งแรก แนะนำทำต่อเนื่องสัปดาห์ละ 1 ครั้ง',
    },
  ];

  const sampleAppointments: AppointmentInput[] = [
    {
      hn: 'HN-690108',
      patientName: 'นายวีระชัย รุ่งเรือง',
      phone: '085-443-9921',
      appointmentDate: today,
      appointmentTime: '13:30',
      coverageType: 'CSMBS',
      procedures: ['MASSAGE', 'COMPRESS'],
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      status: 'confirmed',
      notes: 'ผู้ป่วยโทรยืนยันเวลานัดแล้ว',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690109',
      patientName: 'นางวรรณา สุขสวัสดิ์',
      phone: '087-120-6654',
      appointmentDate: shiftDateISO(today, 1),
      appointmentTime: '09:00',
      coverageType: 'UC',
      procedures: ['POULTICE', 'HERBAL_MED'],
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      status: 'scheduled',
      notes: 'นัดพอกเข่าครั้งที่ 3',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690103',
      patientName: 'นางสาวอรอนงค์ ใจมั่น',
      phone: '094-662-1183',
      appointmentDate: shiftDateISO(today, 2),
      appointmentTime: '10:00',
      coverageType: 'SSS',
      procedures: ['POSTPARTUM', 'STEAM'],
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      status: 'scheduled',
      notes: 'โปรแกรมทับหม้อเกลือครั้งที่ 3 จาก 5 ครั้ง',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690104',
      patientName: 'นายประสิทธิ์ ใจสะอาด',
      phone: '086-709-3312',
      appointmentDate: shiftDateISO(today, -1),
      appointmentTime: '09:30',
      coverageType: 'LGO',
      procedures: ['MASSAGE', 'แช่เท้าสมุนไพร'],
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      status: 'arrived',
      notes: 'มารับบริการตามนัดเรียบร้อยแล้ว',
      linkedVisitId: '',
    },
  ];

  const createdVisits: VisitRecord[] = sampleVisits.map((v) => ({
    id: sanitizeId('samplev'),
    ownerId: LOCAL_OWNER_ID,
    ...v,
    createdAt: now,
    updatedAt: now,
  }));

  const createdAppointments: AppointmentRecord[] = sampleAppointments.map((a) => ({
    id: sanitizeId('samplea'),
    ownerId: LOCAL_OWNER_ID,
    ...a,
    createdAt: now,
    updatedAt: now,
  }));

  return {
    ...state,
    visits: [...createdVisits, ...state.visits],
    appointments: [...createdAppointments, ...state.appointments],
    settings: {
      ...state.settings,
      seededSampleData: true,
      updatedAt: now,
    },
  };
}

export type RetentionPurgeMode =
  | 'older_than_3_years'
  | 'past_fiscal_years'
  | 'specific_fiscal_year'
  | 'custom_date_range';

export type FiscalYearCycle = 'thai_gov' | 'calendar';

export interface RetentionPurgeOptions {
  mode: RetentionPurgeMode;
  specificFiscalYearCE?: number;
  fiscalYearCycle?: FiscalYearCycle;
  customStartDate?: string;
  customEndDate?: string;
  includeVisits: boolean;
  includeAppointments: boolean;
  includeClosedDates: boolean;
}

export interface RetentionDateMatcher {
  matches: (isoDate: string) => boolean;
  summaryLabel: string;
  rangeDescription: string;
}

export interface RetentionPurgeCounts {
  visits: number;
  appointments: number;
  closedDates: number;
  total: number;
  remainingTotal: number;
  summaryLabel: string;
  rangeDescription: string;
}

export function collectPastFiscalYearsCE(
  state: LocalClinicState,
  todayISO = getTodayISO(),
): number[] {
  const currentFyCE = getThaiFiscalYearCE(todayISO) ?? new Date().getFullYear();
  const years = new Set<number>([currentFyCE - 1, currentFyCE - 2, currentFyCE - 3]);

  const addIfPast = (dateStr: string) => {
    const fy = getThaiFiscalYearCE(dateStr);
    if (fy !== null && fy < currentFyCE) {
      years.add(fy);
    }
  };

  for (const v of state.visits) addIfPast(v.visitDate);
  for (const a of state.appointments) addIfPast(a.appointmentDate);
  for (const c of state.closedDates) addIfPast(c.date);

  return Array.from(years).sort((a, b) => b - a);
}

export function getRetentionDateMatcher(
  options: Pick<
    RetentionPurgeOptions,
    'mode' | 'specificFiscalYearCE' | 'fiscalYearCycle' | 'customStartDate' | 'customEndDate'
  >,
  todayISO = getTodayISO(),
): RetentionDateMatcher {
  const currentFyCE = getThaiFiscalYearCE(todayISO) ?? new Date().getFullYear();

  if (options.mode === 'older_than_3_years') {
    const cutoffISO = shiftYearsISO(todayISO, -3);
    return {
      matches: (isoDate: string) => isValidISODate(isoDate) && isoDate < cutoffISO,
      summaryLabel: 'ข้อมูลเก่ากว่า 3 ปีย้อนหลัง',
      rangeDescription: `รายการที่มีวันที่ก่อน ${formatThaiDate(cutoffISO)}`,
    };
  }

  if (options.mode === 'past_fiscal_years') {
    const currentRange = getThaiFiscalYearRange(currentFyCE);
    const prevFyBE = currentFyCE - 1 + 543;
    return {
      matches: (isoDate: string) => isValidISODate(isoDate) && isoDate < currentRange.startISO,
      summaryLabel: `ปีงบประมาณที่ผ่านมาทั้งหมด (พ.ศ. ${prevFyBE} และก่อนหน้า)`,
      rangeDescription: `รายการที่มีวันที่ก่อน ${formatThaiDate(currentRange.startISO)} (เก็บข้อมูลปีงบประมาณปัจจุบัน พ.ศ. ${currentRange.fyBE})`,
    };
  }

  if (options.mode === 'custom_date_range') {
    const start = options.customStartDate?.trim() ?? '';
    const end = options.customEndDate?.trim() ?? '';
    const validRange = isValidISODate(start) && isValidISODate(end) && start <= end;
    return {
      matches: (isoDate: string) =>
        validRange && isValidISODate(isoDate) && isoDate >= start && isoDate <= end,
      summaryLabel: 'ช่วงวันที่กำหนดเอง',
      rangeDescription: validRange
        ? `ช่วงวันที่ ${formatThaiDate(start)} – ${formatThaiDate(end)}`
        : 'กรุณาระบุวันเริ่มต้นและวันสิ้นสุดให้ถูกต้อง (วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด)',
    };
  }

  const rawTargetFyCE = options.specificFiscalYearCE ?? currentFyCE - 1;
  const targetFyCE =
    Number.isInteger(rawTargetFyCE) && rawTargetFyCE >= 1900 && rawTargetFyCE <= 2200
      ? rawTargetFyCE
      : currentFyCE - 1;
  const cycle: FiscalYearCycle = options.fiscalYearCycle ?? 'thai_gov';

  if (cycle === 'calendar') {
    const fyBE = targetFyCE + 543;
    const startISO = `${targetFyCE}-01-01`;
    const endISO = `${targetFyCE}-12-31`;
    return {
      matches: (isoDate: string) =>
        isValidISODate(isoDate) && isoDate >= startISO && isoDate <= endISO,
      summaryLabel: `ปีปฏิทิน พ.ศ. ${fyBE}`,
      rangeDescription: `ช่วงวันที่ 1 ม.ค. ${fyBE} – 31 ธ.ค. ${fyBE}`,
    };
  }

  const targetRange = getThaiFiscalYearRange(targetFyCE);
  return {
    matches: (isoDate: string) =>
      isValidISODate(isoDate) && isoDate >= targetRange.startISO && isoDate <= targetRange.endISO,
    summaryLabel: `ปีงบประมาณ พ.ศ. ${targetRange.fyBE}`,
    rangeDescription: `ช่วงวันที่ ${targetRange.rangeLabelThai}`,
  };
}

export function countPurgeMatches(
  state: LocalClinicState,
  options: RetentionPurgeOptions,
  todayISO = getTodayISO(),
): RetentionPurgeCounts {
  const { matches, summaryLabel, rangeDescription } = getRetentionDateMatcher(options, todayISO);

  const visits = options.includeVisits
    ? state.visits.filter((v) => matches(v.visitDate)).length
    : 0;
  const appointments = options.includeAppointments
    ? state.appointments.filter((a) => matches(a.appointmentDate)).length
    : 0;
  const closedDates = options.includeClosedDates
    ? state.closedDates.filter((c) => matches(c.date)).length
    : 0;

  const total = visits + appointments + closedDates;
  const totalExisting =
    state.visits.length + state.appointments.length + state.closedDates.length;

  return {
    visits,
    appointments,
    closedDates,
    total,
    remainingTotal: Math.max(0, totalExisting - total),
    summaryLabel,
    rangeDescription,
  };
}

export function purgeLocalClinicData(
  state: LocalClinicState,
  options: RetentionPurgeOptions,
  todayISO = getTodayISO(),
): { nextState: LocalClinicState; removed: RetentionPurgeCounts } {
  const { matches } = getRetentionDateMatcher(options, todayISO);
  const removed = countPurgeMatches(state, options, todayISO);

  const nextVisits = options.includeVisits
    ? state.visits.filter((v) => !matches(v.visitDate))
    : state.visits;
  const nextAppointments = options.includeAppointments
    ? state.appointments.filter((a) => !matches(a.appointmentDate))
    : state.appointments;
  const nextClosedDates = options.includeClosedDates
    ? state.closedDates.filter((c) => !matches(c.date))
    : state.closedDates;

  return {
    removed,
    nextState: {
      ...state,
      visits: nextVisits,
      appointments: nextAppointments,
      closedDates: nextClosedDates,
    },
  };
}

