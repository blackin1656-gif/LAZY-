import { Timestamp } from 'firebase/firestore';
import type {
  AppointmentRecord,
  AppointmentStatus,
  ClosedAppointmentDate,
  CoverageType,
  VisitRecord,
  VisitSource,
  VisitStatus,
} from '../types/clinic';
import { DEFAULT_HIS_KEYWORDS, DEFAULT_TTM_PRACTITIONER } from '../types/clinic';
import {
  buildLocalClosedDateDocId,
  DEFAULT_CLINIC_NAME,
  LOCAL_OWNER_ID,
  type LocalClinicState,
} from './localClinicStore';
import { sanitizeId } from './validation';

const SHEETS_LINK_STORAGE_KEY = 'lazy_ttm_gsheets_webapp_v2';
const TOMBSTONE_STORAGE_KEY = 'lazy_ttm_gsheets_tombstones_v2';
const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type SyncTombstones = Record<string, number>;

export interface GoogleSheetsLinkMeta {
  webAppUrl: string;
  spreadsheetUrl?: string;
  spreadsheetTitle?: string;
  lastSyncedAt?: string;
  lastRevision?: number;
  realtimeEnabled: boolean;
}

export interface SyncWireVisit {
  id: string;
  hn: string;
  patientName: string;
  phone: string;
  visitDate: string;
  visitTime: string;
  coverageType: CoverageType;
  procedures: string[];
  diagnosis: string;
  practitioner: string;
  feeAmount: number;
  status: VisitStatus;
  source: VisitSource;
  hisDepartment: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SyncWireAppointment {
  id: string;
  hn: string;
  patientName: string;
  phone: string;
  appointmentDate: string;
  appointmentTime: string;
  coverageType: CoverageType;
  procedures: string[];
  practitioner: string;
  status: AppointmentStatus;
  notes: string;
  linkedVisitId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SyncWireClosedDate {
  id: string;
  date: string;
  reason: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SyncWireSettings {
  clinicName: string;
  defaultPractitioner: string;
  practitioners: string[];
  departmentKeywords: string[];
  updatedAtMs: number;
}

export interface SyncWirePayload {
  visits: SyncWireVisit[];
  appointments: SyncWireAppointment[];
  closedDates: SyncWireClosedDate[];
  settings: SyncWireSettings;
}

interface AppsScriptResponse {
  ok?: boolean;
  error?: string;
  spreadsheetTitle?: string;
  spreadsheetUrl?: string;
  revision?: number;
  syncedAt?: string;
  data?: Partial<SyncWirePayload>;
  tombstones?: SyncTombstones;
}

export interface RemoteSyncResult {
  state: LocalClinicState;
  meta: GoogleSheetsLinkMeta;
  tombstones: SyncTombstones;
  revision: number;
}

const VALID_COVERAGE = new Set<CoverageType>([
  'UC',
  'SSS',
  'CSMBS',
  'LGO',
  'SELF_PAY',
  'OTHER',
]);
const VALID_VISIT_STATUS = new Set<VisitStatus>([
  'waiting',
  'in_progress',
  'completed',
  'cancelled',
]);
const VALID_VISIT_SOURCE = new Set<VisitSource>(['manual', 'his_import', 'appointment']);
const VALID_APPT_STATUS = new Set<AppointmentStatus>([
  'scheduled',
  'confirmed',
  'arrived',
  'missed',
  'cancelled',
]);

export function normalizeWebAppUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    const isGoogleScript =
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com') &&
      parsed.pathname.includes('/macros/');
    if (!isGoogleScript) return '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function isGoogleSheetEditUrl(raw: string): boolean {
  return /docs\.google\.com\/spreadsheets\/d\//i.test(raw.trim());
}

export function buildDeviceShareSyncUrl(webAppUrl: string): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('sync', webAppUrl);
  return url.toString();
}

export function extractSyncUrlFromWindowLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('sync');
    if (!raw) return '';
    return normalizeWebAppUrl(raw);
  } catch {
    return '';
  }
}

export function clearSyncParamFromWindowLocation(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('sync')) return;
    url.searchParams.delete('sync');
    const clean = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, document.title, clean || '/');
  } catch {
    // Ignore history API restrictions
  }
}

export function loadGoogleSheetsMeta(): GoogleSheetsLinkMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SHEETS_LINK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleSheetsLinkMeta>;
    const normalized = normalizeWebAppUrl(parsed.webAppUrl || '');
    if (!normalized) return null;
    return {
      webAppUrl: normalized,
      spreadsheetUrl: parsed.spreadsheetUrl || undefined,
      spreadsheetTitle: parsed.spreadsheetTitle || undefined,
      lastSyncedAt: parsed.lastSyncedAt || undefined,
      lastRevision: typeof parsed.lastRevision === 'number' ? parsed.lastRevision : undefined,
      realtimeEnabled: Boolean(parsed.realtimeEnabled),
    };
  } catch {
    return null;
  }
}

export function saveGoogleSheetsMeta(meta: GoogleSheetsLinkMeta | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!meta) {
      window.localStorage.removeItem(SHEETS_LINK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SHEETS_LINK_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function pruneTombstones(tombstones: SyncTombstones): SyncTombstones {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  const cleaned: SyncTombstones = {};
  for (const [id, ts] of Object.entries(tombstones)) {
    if (typeof ts === 'number' && Number.isFinite(ts) && ts >= cutoff) {
      cleaned[id] = ts;
    }
  }
  return cleaned;
}

export function loadSyncTombstones(): SyncTombstones {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TOMBSTONE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SyncTombstones;
    if (!parsed || typeof parsed !== 'object') return {};
    return pruneTombstones(parsed);
  } catch {
    return {};
  }
}

export function saveSyncTombstones(tombstones: SyncTombstones): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TOMBSTONE_STORAGE_KEY,
      JSON.stringify(pruneTombstones(tombstones)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function serializeClinicStateForWire(state: LocalClinicState): SyncWirePayload {
  const fallbackNow = Date.now();
  return {
    visits: state.visits.map((v) => ({
      id: v.id,
      hn: v.hn || '',
      patientName: v.patientName || '',
      phone: v.phone || '',
      visitDate: v.visitDate || '',
      visitTime: v.visitTime || '',
      coverageType: v.coverageType,
      procedures: Array.isArray(v.procedures) ? v.procedures : [],
      diagnosis: v.diagnosis || '',
      practitioner: v.practitioner || '',
      feeAmount: Number.isFinite(v.feeAmount) ? v.feeAmount : 0,
      status: v.status,
      source: v.source,
      hisDepartment: v.hisDepartment || '',
      notes: v.notes || '',
      createdAtMs: v.createdAt?.toMillis() ?? fallbackNow,
      updatedAtMs: v.updatedAt?.toMillis() ?? v.createdAt?.toMillis() ?? fallbackNow,
    })),
    appointments: state.appointments.map((a) => ({
      id: a.id,
      hn: a.hn || '',
      patientName: a.patientName || '',
      phone: a.phone || '',
      appointmentDate: a.appointmentDate || '',
      appointmentTime: a.appointmentTime || '',
      coverageType: a.coverageType,
      procedures: Array.isArray(a.procedures) ? a.procedures : [],
      practitioner: a.practitioner || '',
      status: a.status,
      notes: a.notes || '',
      linkedVisitId: a.linkedVisitId || '',
      createdAtMs: a.createdAt?.toMillis() ?? fallbackNow,
      updatedAtMs: a.updatedAt?.toMillis() ?? a.createdAt?.toMillis() ?? fallbackNow,
    })),
    closedDates: state.closedDates.map((c) => ({
      id: c.id,
      date: c.date,
      reason: c.reason || '',
      createdAtMs: c.createdAt?.toMillis() ?? fallbackNow,
      updatedAtMs: c.updatedAt?.toMillis() ?? c.createdAt?.toMillis() ?? fallbackNow,
    })),
    settings: {
      clinicName: state.settings.clinicName || DEFAULT_CLINIC_NAME,
      defaultPractitioner: state.settings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER,
      practitioners:
        Array.isArray(state.settings.practitioners) && state.settings.practitioners.length > 0
          ? state.settings.practitioners
          : [state.settings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER],
      departmentKeywords:
        Array.isArray(state.settings.departmentKeywords) &&
        state.settings.departmentKeywords.length > 0
          ? state.settings.departmentKeywords
          : [...DEFAULT_HIS_KEYWORDS],
      updatedAtMs: state.settings.updatedAt?.toMillis() ?? fallbackNow,
    },
  };
}

function toTimestamp(ms?: number): Timestamp {
  if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
    return Timestamp.fromMillis(ms);
  }
  return Timestamp.fromMillis(Date.now());
}

/**
 * Normalizes date strings returned from Google Sheets (e.g. "2026-12-24", "2026/12/24",
 * "24/12/2026", "24/12/2569", "'2026-12-24", or ISO timestamps) back to YYYY-MM-DD (CE)
 * so appointments and visits never vanish from calendar/date filters.
 */
export function normalizeSyncedISODate(raw: unknown): string {
  const cleaned = String(raw ?? '').trim().replace(/^'+/, '');
  if (!cleaned) return '';

  // ISO date or ISO datetime: YYYY-MM-DD or YYYY/MM/DD (supports BE years >= 2400)
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  if (ymd) {
    let year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (year >= 2400) year -= 543;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (common in Thai locale Sheets, supports BE years >= 2400)
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(cleaned);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year >= 2400) year -= 543;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return cleaned;
}

export function hydrateClinicStateFromWire(
  wire: Partial<SyncWirePayload> | undefined,
  existingImportLogs: LocalClinicState['importLogs'] = [],
): LocalClinicState {
  const visits: VisitRecord[] = Array.isArray(wire?.visits)
    ? wire.visits
        .filter((v): v is SyncWireVisit => Boolean(v && typeof v === 'object'))
        .map((v) => ({
          id: (v.id || '').trim() || sanitizeId('visit'),
          ownerId: LOCAL_OWNER_ID,
          hn: String(v.hn ?? '').trim(),
          patientName: String(v.patientName ?? '').trim(),
          phone: String(v.phone ?? '').trim(),
          visitDate: normalizeSyncedISODate(v.visitDate),
          visitTime: String(v.visitTime ?? '').trim().replace(/^'+/, ''),
          coverageType: VALID_COVERAGE.has(v.coverageType) ? v.coverageType : 'UC',
          procedures: Array.isArray(v.procedures)
            ? v.procedures.map((p) => String(p).trim()).filter(Boolean)
            : [],
          diagnosis: String(v.diagnosis ?? '').trim(),
          practitioner: String(v.practitioner ?? '').trim(),
          feeAmount: Number.isFinite(Number(v.feeAmount)) ? Math.max(0, Number(v.feeAmount)) : 0,
          status: VALID_VISIT_STATUS.has(v.status) ? v.status : 'completed',
          source: VALID_VISIT_SOURCE.has(v.source) ? v.source : 'manual',
          hisDepartment: String(v.hisDepartment ?? '').trim(),
          notes: String(v.notes ?? '').trim(),
          createdAt: toTimestamp(v.createdAtMs),
          updatedAt: toTimestamp(v.updatedAtMs ?? v.createdAtMs),
        }))
    : [];

  const appointments: AppointmentRecord[] = Array.isArray(wire?.appointments)
    ? wire.appointments
        .filter((a): a is SyncWireAppointment => Boolean(a && typeof a === 'object'))
        .map((a) => ({
          id: (a.id || '').trim() || sanitizeId('appt'),
          ownerId: LOCAL_OWNER_ID,
          hn: String(a.hn ?? '').trim(),
          patientName: String(a.patientName ?? '').trim(),
          phone: String(a.phone ?? '').trim(),
          appointmentDate: normalizeSyncedISODate(a.appointmentDate),
          appointmentTime: String(a.appointmentTime ?? '').trim().replace(/^'+/, ''),
          coverageType: VALID_COVERAGE.has(a.coverageType) ? a.coverageType : 'UC',
          procedures: Array.isArray(a.procedures)
            ? a.procedures.map((p) => String(p).trim()).filter(Boolean)
            : [],
          practitioner: String(a.practitioner ?? '').trim(),
          status: VALID_APPT_STATUS.has(a.status) ? a.status : 'scheduled',
          notes: String(a.notes ?? '').trim(),
          linkedVisitId: String(a.linkedVisitId ?? '').trim(),
          createdAt: toTimestamp(a.createdAtMs),
          updatedAt: toTimestamp(a.updatedAtMs ?? a.createdAtMs),
        }))
    : [];

  const closedDates: ClosedAppointmentDate[] = Array.isArray(wire?.closedDates)
    ? wire.closedDates
        .map((c) => ({
          raw: c,
          date: c && typeof c === 'object' ? normalizeSyncedISODate(c.date) : '',
        }))
        .filter(
          (item): item is { raw: SyncWireClosedDate; date: string } =>
            Boolean(item.raw && typeof item.raw === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)),
        )
        .map(({ raw: c, date }) => ({
          id: (c.id || '').trim() || buildLocalClosedDateDocId(date),
          ownerId: LOCAL_OWNER_ID,
          date,
          reason: String(c.reason ?? '').trim(),
          createdAt: toTimestamp(c.createdAtMs),
          updatedAt: toTimestamp(c.updatedAtMs ?? c.createdAtMs),
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

  const rawSettings = wire?.settings;
  const defaultPractitioner =
    String(rawSettings?.defaultPractitioner ?? '').trim() || DEFAULT_TTM_PRACTITIONER;
  const practitioners = Array.from(
    new Set(
      [
        defaultPractitioner,
        ...(Array.isArray(rawSettings?.practitioners) ? rawSettings.practitioners : []),
      ]
        .map((p) => String(p ?? '').trim())
        .filter(Boolean),
    ),
  );
  const departmentKeywords =
    Array.isArray(rawSettings?.departmentKeywords) && rawSettings.departmentKeywords.length > 0
      ? Array.from(
          new Set(rawSettings.departmentKeywords.map((k) => String(k ?? '').trim()).filter(Boolean)),
        )
      : [...DEFAULT_HIS_KEYWORDS];

  const settingsTs = toTimestamp(rawSettings?.updatedAtMs);

  return {
    visits,
    appointments,
    closedDates,
    importLogs: existingImportLogs,
    settings: {
      ownerId: LOCAL_OWNER_ID,
      clinicName: String(rawSettings?.clinicName ?? '').trim() || DEFAULT_CLINIC_NAME,
      defaultPractitioner,
      practitioners,
      departmentKeywords,
      seededSampleData: visits.length > 0 || appointments.length > 0,
      createdAt: settingsTs,
      updatedAt: settingsTs,
    },
  };
}

/**
 * Deterministic fingerprint used to prevent infinite push/pull loops across devices.
 */
export function computeClinicFingerprint(state: LocalClinicState): string {
  const visits = [...state.visits]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((v) => ({
      id: v.id,
      hn: v.hn,
      patientName: v.patientName,
      phone: v.phone,
      visitDate: v.visitDate,
      visitTime: v.visitTime,
      coverageType: v.coverageType,
      procedures: v.procedures,
      diagnosis: v.diagnosis,
      practitioner: v.practitioner,
      feeAmount: v.feeAmount,
      status: v.status,
      source: v.source,
      hisDepartment: v.hisDepartment,
      notes: v.notes,
    }));

  const appointments = [...state.appointments]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a) => ({
      id: a.id,
      hn: a.hn,
      patientName: a.patientName,
      phone: a.phone,
      appointmentDate: a.appointmentDate,
      appointmentTime: a.appointmentTime,
      coverageType: a.coverageType,
      procedures: a.procedures,
      practitioner: a.practitioner,
      status: a.status,
      notes: a.notes,
      linkedVisitId: a.linkedVisitId,
    }));

  const closedDates = [...state.closedDates]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => ({ id: c.id, date: c.date, reason: c.reason }));

  const settings = {
    clinicName: state.settings.clinicName,
    defaultPractitioner: state.settings.defaultPractitioner,
    practitioners: state.settings.practitioners ?? [],
    departmentKeywords: state.settings.departmentKeywords,
  };

  return JSON.stringify({ visits, appointments, closedDates, settings });
}

export function mergeSyncTombstones(a: SyncTombstones, b: SyncTombstones): SyncTombstones {
  const merged: SyncTombstones = {};
  for (const src of [a, b]) {
    for (const [id, ts] of Object.entries(src)) {
      if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        merged[id] = Math.max(merged[id] ?? 0, ts);
      }
    }
  }
  return pruneTombstones(merged);
}

function mergeTimestampedCollection<
  T extends { id: string; createdAt?: Timestamp; updatedAt?: Timestamp },
>(remoteItems: T[], localItems: T[], tombstones: SyncTombstones): T[] {
  const map = new Map<string, T>();
  for (const item of remoteItems) {
    if (!item?.id) continue;
    map.set(item.id, item);
  }
  for (const item of localItems) {
    if (!item?.id) continue;
    const existing = map.get(item.id);
    const localUpdated = item.updatedAt?.toMillis() ?? item.createdAt?.toMillis() ?? 0;
    const remoteUpdated = existing?.updatedAt?.toMillis() ?? existing?.createdAt?.toMillis() ?? 0;
    if (!existing || localUpdated >= remoteUpdated) {
      map.set(item.id, item);
    }
  }

  const merged: T[] = [];
  for (const [id, item] of map.entries()) {
    const deletedAt = tombstones[id] ?? 0;
    const updatedAt = item.updatedAt?.toMillis() ?? item.createdAt?.toMillis() ?? 0;
    if (deletedAt > 0 && deletedAt >= updatedAt) continue;
    merged.push(item);
  }
  return merged;
}

/**
 * Safely merges remote Google Sheet state with the latest local state on the client.
 * Guarantees that newly created or edited local records (e.g. appointments created while
 * a background GET/POST is in flight) are NEVER overwritten or wiped by a stale response.
 */
export function mergeClinicStates(
  localState: LocalClinicState,
  remoteState: LocalClinicState,
  tombstones: SyncTombstones,
): LocalClinicState {
  const visits = mergeTimestampedCollection(
    remoteState.visits,
    localState.visits,
    tombstones,
  ).sort((a, b) =>
    `${b.visitDate} ${b.visitTime}`.localeCompare(`${a.visitDate} ${a.visitTime}`),
  );

  const appointments = mergeTimestampedCollection(
    remoteState.appointments,
    localState.appointments,
    tombstones,
  ).sort((a, b) =>
    `${a.appointmentDate} ${a.appointmentTime}`.localeCompare(
      `${b.appointmentDate} ${b.appointmentTime}`,
    ),
  );

  const closedDates = mergeTimestampedCollection(
    remoteState.closedDates,
    localState.closedDates,
    tombstones,
  ).sort((a, b) => a.date.localeCompare(b.date));

  const localSettingsTs = localState.settings.updatedAt?.toMillis() ?? 0;
  const remoteSettingsTs = remoteState.settings.updatedAt?.toMillis() ?? 0;
  const newerSettings =
    localSettingsTs >= remoteSettingsTs ? localState.settings : remoteState.settings;
  const olderSettings =
    localSettingsTs >= remoteSettingsTs ? remoteState.settings : localState.settings;

  const practitioners = Array.from(
    new Set(
      [
        newerSettings.defaultPractitioner,
        ...(newerSettings.practitioners ?? []),
        ...(olderSettings.practitioners ?? []),
      ]
        .map((p) => (p || '').trim())
        .filter(Boolean),
    ),
  );

  const departmentKeywords =
    newerSettings.departmentKeywords?.length > 0
      ? newerSettings.departmentKeywords
      : olderSettings.departmentKeywords?.length > 0
        ? olderSettings.departmentKeywords
        : [...DEFAULT_HIS_KEYWORDS];

  const mergedTs = Timestamp.fromMillis(Math.max(localSettingsTs, remoteSettingsTs, Date.now()));

  return {
    visits,
    appointments,
    closedDates,
    importLogs: localState.importLogs,
    settings: {
      ownerId: LOCAL_OWNER_ID,
      clinicName: newerSettings.clinicName || olderSettings.clinicName || DEFAULT_CLINIC_NAME,
      defaultPractitioner:
        newerSettings.defaultPractitioner ||
        olderSettings.defaultPractitioner ||
        DEFAULT_TTM_PRACTITIONER,
      practitioners:
        practitioners.length > 0
          ? practitioners
          : [newerSettings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER],
      departmentKeywords,
      seededSampleData: Boolean(
        localState.settings.seededSampleData ||
          remoteState.settings.seededSampleData ||
          visits.length > 0 ||
          appointments.length > 0,
      ),
      createdAt: localState.settings.createdAt ?? remoteState.settings.createdAt ?? mergedTs,
      updatedAt: mergedTs,
    },
  };
}

async function parseAppsScriptJson(res: Response): Promise<AppsScriptResponse> {
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`เชื่อมต่อ Google Sheet ไม่สำเร็จ (รหัส ${res.status})`);
  }
  let parsed: AppsScriptResponse;
  try {
    parsed = JSON.parse(rawText) as AppsScriptResponse;
  } catch {
    throw new Error(
      'ลิงก์ Web App ไม่ตอบกลับเป็นข้อมูล JSON — กรุณาตรวจสอบว่าได้ Deploy เป็น Web App และตั้งค่า "Who has access" เป็น "Anyone" แล้ว',
    );
  }
  if (!parsed.ok) {
    throw new Error(parsed.error || 'Google Apps Script แจ้งข้อผิดพลาดระหว่างซิงค์ข้อมูล');
  }
  return parsed;
}

export async function pullClinicFromAppsScript(
  webAppUrl: string,
  existingImportLogs: LocalClinicState['importLogs'] = [],
  realtimeEnabled = true,
): Promise<RemoteSyncResult> {
  const normalized = normalizeWebAppUrl(webAppUrl);
  if (!normalized) {
    throw new Error(
      'ลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ Google Apps Script Web App ที่ขึ้นต้นด้วย https://script.google.com/macros/s/.../exec',
    );
  }

  const endpoint = `${normalized}?action=pull&_t=${Date.now()}`;
  const res = await fetch(endpoint, {
    method: 'GET',
    redirect: 'follow',
  });
  const json = await parseAppsScriptJson(res);
  const state = hydrateClinicStateFromWire(json.data, existingImportLogs);
  const tombstones = pruneTombstones(json.tombstones ?? {});
  const revision = typeof json.revision === 'number' ? json.revision : 0;

  const meta: GoogleSheetsLinkMeta = {
    webAppUrl: normalized,
    spreadsheetUrl: json.spreadsheetUrl || undefined,
    spreadsheetTitle: json.spreadsheetTitle || 'Google Sheet คลินิก LAZY',
    lastSyncedAt: json.syncedAt || new Date().toISOString(),
    lastRevision: revision,
    realtimeEnabled,
  };

  return { state, meta, tombstones, revision };
}

export async function syncClinicWithAppsScript(
  webAppUrl: string,
  localState: LocalClinicState,
  tombstones: SyncTombstones,
  mode: 'sync' | 'replace' = 'sync',
  realtimeEnabled = true,
): Promise<RemoteSyncResult> {
  const normalized = normalizeWebAppUrl(webAppUrl);
  if (!normalized) {
    throw new Error(
      'ลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ Google Apps Script Web App ที่ขึ้นต้นด้วย https://script.google.com/macros/s/.../exec',
    );
  }

  const payload = {
    action: mode,
    data: serializeClinicStateForWire(localState),
    tombstones: pruneTombstones(tombstones),
  };

  // text/plain avoids CORS preflight so Google Apps Script Web Apps work seamlessly on Cloudflare & mobile
  const res = await fetch(normalized, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });

  const json = await parseAppsScriptJson(res);
  const mergedState = hydrateClinicStateFromWire(json.data, localState.importLogs);
  const mergedTombstones = pruneTombstones(json.tombstones ?? {});
  const revision = typeof json.revision === 'number' ? json.revision : 0;

  const meta: GoogleSheetsLinkMeta = {
    webAppUrl: normalized,
    spreadsheetUrl: json.spreadsheetUrl || undefined,
    spreadsheetTitle: json.spreadsheetTitle || 'Google Sheet คลินิก LAZY',
    lastSyncedAt: json.syncedAt || new Date().toISOString(),
    lastRevision: revision,
    realtimeEnabled,
  };

  return {
    state: mergedState,
    meta,
    tombstones: mergedTombstones,
    revision,
  };
}

/**
 * Ready-to-paste Google Apps Script for multi-device real-time sync WITHOUT Google Sign-In.
 * Uses LockService to safely merge simultaneous updates from 2+ devices.
 */
export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * LAZY แพทย์แผนไทย — Multi-Device Real-Time Sync Bridge (ไม่ต้องล็อกอิน Google)
 * วิธีติดตั้ง:
 * 1. เปิด Google Sheet ของคลินิก -> ส่วนขยาย (Extensions) -> Apps Script
 * 2. ลบโค้ดเดิมทั้งหมดแล้ววางโค้ดนี้ลงไป กดบันทึก
 * 3. กด "ทำให้ใช้งานได้" (Deploy) -> "การทำให้ใช้งานได้รายการใหม่" (New deployment)
 * 4. เลือกประเภท "เว็บแอป" (Web app)
 *    - ดำเนินการในฐานะ (Execute as): ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง (Who has access): ทุกคน (Anyone)
 * 5. กด "ทำให้ใช้งานได้" และคัดลอก Web app URL ไปวางในระบบ LAZY
 */

const TABS = {
  visits: 'ทะเบียนผู้รับบริการ',
  appointments: 'ตารางนัดหมาย',
  closedDates: 'วันปิดรับนัด',
  settings: 'ข้อมูลคลินิก',
};

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const state = readAllFromSheet_(ss);
    return jsonResponse_({
      ok: true,
      spreadsheetTitle: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      revision: state.revision,
      syncedAt: new Date().toISOString(),
      data: state.data,
      tombstones: state.tombstones,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const bodyText = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(bodyText);
    const action = payload.action || 'sync';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const current = readAllFromSheet_(ss);

    let nextData;
    let nextTombstones;

    if (action === 'replace') {
      nextData = normalizeIncomingData_(payload.data || {});
      nextTombstones = {};
    } else {
      const incoming = normalizeIncomingData_(payload.data || {});
      nextTombstones = mergeTombstones_(current.tombstones, payload.tombstones || {});
      nextData = {
        visits: mergeRecords_(current.data.visits, incoming.visits, nextTombstones),
        appointments: mergeRecords_(current.data.appointments, incoming.appointments, nextTombstones),
        closedDates: mergeRecords_(current.data.closedDates, incoming.closedDates, nextTombstones),
        settings: mergeSettings_(current.data.settings, incoming.settings),
      };
    }

    const nextRevision = (current.revision || 0) + 1;
    writeAllToSheet_(ss, nextData, nextTombstones, nextRevision);

    return jsonResponse_({
      ok: true,
      spreadsheetTitle: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      revision: nextRevision,
      syncedAt: new Date().toISOString(),
      data: nextData,
      tombstones: nextTombstones,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function safeJsonParse_(str, fallback) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch (_) { return fallback; }
}

function num_(v, fallback) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, '').trim());
  return isFinite(n) ? n : fallback;
}

function normalizeIncomingData_(d) {
  return {
    visits: Array.isArray(d.visits) ? d.visits : [],
    appointments: Array.isArray(d.appointments) ? d.appointments : [],
    closedDates: Array.isArray(d.closedDates) ? d.closedDates : [],
    settings: d.settings || {},
  };
}

function mergeTombstones_(a, b) {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  const merged = {};
  [a || {}, b || {}].forEach(function (src) {
    Object.keys(src).forEach(function (id) {
      const ts = num_(src[id], 0);
      if (ts >= cutoff) {
        merged[id] = Math.max(merged[id] || 0, ts);
      }
    });
  });
  return merged;
}

function mergeRecords_(remoteList, incomingList, tombstones) {
  const map = {};
  (remoteList || []).forEach(function (item) {
    if (!item || !item.id) return;
    map[item.id] = item;
  });
  (incomingList || []).forEach(function (item) {
    if (!item || !item.id) return;
    const prev = map[item.id];
    if (!prev || num_(item.updatedAtMs, 0) >= num_(prev.updatedAtMs, 0)) {
      map[item.id] = item;
    }
  });
  const result = [];
  Object.keys(map).forEach(function (id) {
    const item = map[id];
    const deletedAt = num_(tombstones[id], 0);
    const updatedAt = num_(item.updatedAtMs, 0);
    if (deletedAt > 0 && deletedAt >= updatedAt) return;
    result.push(item);
  });
  return result;
}

function mergeSettings_(remote, incoming) {
  const r = remote || {};
  const i = incoming || {};
  const newer = num_(i.updatedAtMs, 0) >= num_(r.updatedAtMs, 0) ? i : r;
  const practSet = {};
  const practs = [];
  [].concat(newer.practitioners || [], r.practitioners || [], i.practitioners || []).forEach(function (p) {
    const s = String(p || '').trim();
    if (s && !practSet[s.toLowerCase()]) {
      practSet[s.toLowerCase()] = true;
      practs.push(s);
    }
  });
  return {
    clinicName: newer.clinicName || r.clinicName || i.clinicName || 'LAZY แพทย์แผนไทย',
    defaultPractitioner: newer.defaultPractitioner || r.defaultPractitioner || i.defaultPractitioner || '',
    practitioners: practs,
    departmentKeywords: (newer.departmentKeywords && newer.departmentKeywords.length)
      ? newer.departmentKeywords
      : (r.departmentKeywords || i.departmentKeywords || []),
    updatedAtMs: Math.max(num_(r.updatedAtMs, 0), num_(i.updatedAtMs, 0), Date.now()),
  };
}

function readRows_(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getDisplayValues();
}

function readAllFromSheet_(ss) {
  const visits = readRows_(ss, TABS.visits).filter(function (r) { return r[0] || r[2] || r[3]; }).map(function (r) {
    return {
      id: r[0] || '',
      visitDate: r[1] || '',
      visitTime: r[2] || '',
      hn: r[3] || '',
      patientName: r[4] || '',
      phone: r[5] || '',
      coverageType: r[6] || 'UC',
      procedures: safeJsonParse_(r[7], []),
      diagnosis: r[8] || '',
      practitioner: r[9] || '',
      feeAmount: num_(r[10], 0),
      status: r[11] || 'completed',
      source: r[12] || 'manual',
      hisDepartment: r[13] || '',
      notes: r[14] || '',
      createdAtMs: num_(r[15], 0),
      updatedAtMs: num_(r[16], num_(r[15], 0)),
    };
  });

  const appointments = readRows_(ss, TABS.appointments).filter(function (r) { return r[0] || r[3] || r[4]; }).map(function (r) {
    return {
      id: r[0] || '',
      appointmentDate: r[1] || '',
      appointmentTime: r[2] || '',
      hn: r[3] || '',
      patientName: r[4] || '',
      phone: r[5] || '',
      coverageType: r[6] || 'UC',
      procedures: safeJsonParse_(r[7], []),
      practitioner: r[8] || '',
      status: r[9] || 'scheduled',
      notes: r[10] || '',
      linkedVisitId: r[11] || '',
      createdAtMs: num_(r[12], 0),
      updatedAtMs: num_(r[13], num_(r[12], 0)),
    };
  });

  const closedDates = readRows_(ss, TABS.closedDates).filter(function (r) { return r[1]; }).map(function (r) {
    return {
      id: r[0] || '',
      date: r[1] || '',
      reason: r[2] || '',
      createdAtMs: num_(r[3], 0),
      updatedAtMs: num_(r[4], num_(r[3], 0)),
    };
  });

  const kv = {};
  readRows_(ss, TABS.settings).forEach(function (r) {
    if (r[0]) kv[r[0]] = r[1] || '';
  });

  return {
    revision: num_(kv.sync_revision, 0),
    tombstones: safeJsonParse_(kv.tombstones_json, {}),
    data: {
      visits: visits,
      appointments: appointments,
      closedDates: closedDates,
      settings: {
        clinicName: kv.clinicName || '',
        defaultPractitioner: kv.defaultPractitioner || '',
        practitioners: safeJsonParse_(kv.practitioners_json, []),
        departmentKeywords: safeJsonParse_(kv.departmentKeywords_json, []),
        updatedAtMs: num_(kv.settings_updatedAtMs, 0),
      },
    },
  };
}

function writeTable_(ss, tabName, rows) {
  const sheet = getOrCreateSheet_(ss, tabName);
  sheet.clearContents();
  if (!rows.length) return;
  const range = sheet.getRange(1, 1, rows.length, rows[0].length);
  range.setNumberFormat('@');
  range.setValues(rows);
  sheet.setFrozenRows(1);
}

function writeAllToSheet_(ss, data, tombstones, revision) {
  const visitRows = [[
    'รหัสรายการ', 'วันที่รับบริการ', 'เวลา', 'HN', 'ชื่อ-สกุลผู้ป่วย', 'เบอร์โทร',
    'รหัสสิทธิ', 'หัตถการ (JSON)', 'การวินิจฉัย', 'แพทย์แผนไทย/ผู้นวด', 'ค่าบริการ (บาท)',
    'สถานะ', 'แหล่งข้อมูล', 'แผนก HIS', 'หมายเหตุ', 'createdAtMs', 'updatedAtMs',
  ]].concat((data.visits || []).map(function (v) {
    return [
      String(v.id || ''), String(v.visitDate || ''), String(v.visitTime || ''),
      String(v.hn || ''), String(v.patientName || ''), String(v.phone || ''),
      String(v.coverageType || 'UC'), JSON.stringify(v.procedures || []),
      String(v.diagnosis || ''), String(v.practitioner || ''), String(num_(v.feeAmount, 0)),
      String(v.status || 'completed'), String(v.source || 'manual'),
      String(v.hisDepartment || ''), String(v.notes || ''),
      String(num_(v.createdAtMs, Date.now())), String(num_(v.updatedAtMs, Date.now())),
    ];
  }));

  const apptRows = [[
    'รหัสนัดหมาย', 'วันที่นัด', 'เวลานัด', 'HN', 'ชื่อ-สกุลผู้ป่วย', 'เบอร์โทร',
    'รหัสสิทธิ', 'หัตถการ (JSON)', 'แพทย์แผนไทย/ผู้นวด', 'สถานะ', 'หมายเหตุ',
    'linkedVisitId', 'createdAtMs', 'updatedAtMs',
  ]].concat((data.appointments || []).map(function (a) {
    return [
      String(a.id || ''), String(a.appointmentDate || ''), String(a.appointmentTime || ''),
      String(a.hn || ''), String(a.patientName || ''), String(a.phone || ''),
      String(a.coverageType || 'UC'), JSON.stringify(a.procedures || []),
      String(a.practitioner || ''), String(a.status || 'scheduled'),
      String(a.notes || ''), String(a.linkedVisitId || ''),
      String(num_(a.createdAtMs, Date.now())), String(num_(a.updatedAtMs, Date.now())),
    ];
  }));

  const closedRows = [[
    'รหัสวันปิดนัด', 'วันที่ปิดรับนัด', 'เหตุผล', 'createdAtMs', 'updatedAtMs',
  ]].concat((data.closedDates || []).map(function (c) {
    return [
      String(c.id || ''), String(c.date || ''), String(c.reason || ''),
      String(num_(c.createdAtMs, Date.now())), String(num_(c.updatedAtMs, Date.now())),
    ];
  }));

  const s = data.settings || {};
  const settingsRows = [
    ['หัวข้อ', 'ค่าที่บันทึก'],
    ['clinicName', String(s.clinicName || '')],
    ['defaultPractitioner', String(s.defaultPractitioner || '')],
    ['practitioners_json', JSON.stringify(s.practitioners || [])],
    ['departmentKeywords_json', JSON.stringify(s.departmentKeywords || [])],
    ['settings_updatedAtMs', String(num_(s.updatedAtMs, Date.now()))],
    ['sync_revision', String(revision)],
    ['lastSyncedAt', new Date().toISOString()],
    ['tombstones_json', JSON.stringify(tombstones || {})],
  ];

  writeTable_(ss, TABS.visits, visitRows);
  writeTable_(ss, TABS.appointments, apptRows);
  writeTable_(ss, TABS.closedDates, closedRows);
  writeTable_(ss, TABS.settings, settingsRows);
}
`;
