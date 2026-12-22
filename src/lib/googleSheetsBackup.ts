import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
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
import {
  DEFAULT_HIS_KEYWORDS,
  DEFAULT_TTM_PRACTITIONER,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import { auth } from './firebase';
import {
  buildLocalClosedDateDocId,
  DEFAULT_CLINIC_NAME,
  LOCAL_OWNER_ID,
  type LocalClinicState,
} from './localClinicStore';
import { getTodayISO } from './dateUtils';
import { sanitizeId } from './validation';

export const GOOGLE_SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
];

const SHEETS_META_STORAGE_KEY = 'lazy_ttm_gsheets_meta_v1';

export interface GoogleSheetsLinkMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  lastBackupAt?: string;
}

const SHEET_TABS = {
  visits: 'ทะเบียนผู้รับบริการ',
  appointments: 'ตารางนัดหมาย',
  closedDates: 'วันปิดรับนัด',
  settings: 'ข้อมูลคลินิก',
} as const;

const sheetsProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_SHEETS_SCOPES) {
  sheetsProvider.addScope(scope);
}
sheetsProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory access token cache ONLY (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function initGoogleSheetsAuth(
  onConnected: (user: User, token: string) => void,
  onDisconnected: () => void,
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onConnected(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onDisconnected();
    }
  });
}

export async function connectGoogleSheets(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, sheetsProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เข้าถึง Google Sheets กรุณาลองเชื่อมต่อใหม่อีกครั้ง');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleSheets(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export function getGoogleSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearGoogleSheetsAccessToken(): void {
  cachedAccessToken = null;
}

export function loadGoogleSheetsMeta(): GoogleSheetsLinkMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SHEETS_META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleSheetsLinkMeta>;
    if (!parsed.spreadsheetId || typeof parsed.spreadsheetId !== 'string') return null;
    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetUrl:
        parsed.spreadsheetUrl ||
        `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId}/edit`,
      spreadsheetTitle: parsed.spreadsheetTitle || 'LAZY แพทย์แผนไทย — สำรองข้อมูล',
      lastBackupAt: parsed.lastBackupAt,
    };
  } catch {
    return null;
  }
}

export function saveGoogleSheetsMeta(meta: GoogleSheetsLinkMeta | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!meta) {
      window.localStorage.removeItem(SHEETS_META_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SHEETS_META_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // ignore storage errors
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) return trimmed;
  return '';
}

export class SheetsAuthExpiredError extends Error {
  constructor() {
    super('สิทธิ์การเชื่อมต่อ Google Sheets หมดอายุแล้ว กรุณากดเชื่อมต่อบัญชี Google ใหม่อีกครั้ง');
    this.name = 'SheetsAuthExpiredError';
  }
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (res.status === 401) {
    clearGoogleSheetsAccessToken();
    throw new SheetsAuthExpiredError();
  }

  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string };
  } & T;

  if (!res.ok) {
    const apiMsg = data?.error?.message || `Google Sheets API Error (${res.status})`;
    if (res.status === 403) {
      throw new Error(
        `ไม่มีสิทธิ์เข้าถึงไฟล์ Google Sheet นี้ กรุณาตรวจสอบสิทธิ์การแก้ไขไฟล์ หรือสร้างไฟล์สำรองใหม่ (${apiMsg})`,
      );
    }
    if (res.status === 404) {
      throw new Error('ไม่พบไฟล์ Google Sheet ตามลิงก์หรือรหัสที่ระบุ กรุณาตรวจสอบอีกครั้ง');
    }
    throw new Error(apiMsg);
  }

  return data;
}

interface SheetMetadataResponse {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: { properties?: { sheetId?: number; title?: string } }[];
}

function buildSheetRows(state: LocalClinicState) {
  const visitHeaders = [
    'ID',
    'วันที่รับบริการ',
    'เวลา',
    'HN',
    'ชื่อ-สกุลผู้ป่วย',
    'เบอร์โทร',
    'สิทธิการรักษา',
    'รหัสสิทธิ',
    'หัตถการ',
    'รหัสหัตถการ',
    'การวินิจฉัย',
    'แพทย์แผนไทย',
    'ค่าบริการ (บาท)',
    'สถานะ',
    'แหล่งที่มา',
    'แผนก HIS',
    'หมายเหตุ',
  ];

  const visitRows = state.visits.map((v) => [
    v.id,
    v.visitDate,
    v.visitTime,
    v.hn,
    v.patientName,
    v.phone,
    getCoverageLabel(v.coverageType, true),
    v.coverageType,
    v.procedures.map((p) => getProcedureLabel(p, true)).join(', '),
    v.procedures.join('|'),
    v.diagnosis,
    v.practitioner,
    v.feeAmount,
    v.status,
    v.source,
    v.hisDepartment,
    v.notes,
  ]);

  const apptHeaders = [
    'ID',
    'วันที่นัด',
    'เวลานัด',
    'HN',
    'ชื่อ-สกุลผู้ป่วย',
    'เบอร์โทร',
    'สิทธิการรักษา',
    'รหัสสิทธิ',
    'หัตถการ',
    'รหัสหัตถการ',
    'แพทย์แผนไทย',
    'สถานะนัด',
    'หมายเหตุ',
    'รหัสเชื่อมโยง Visit',
  ];

  const apptRows = state.appointments.map((a) => [
    a.id,
    a.appointmentDate,
    a.appointmentTime,
    a.hn,
    a.patientName,
    a.phone,
    getCoverageLabel(a.coverageType, true),
    a.coverageType,
    a.procedures.map((p) => getProcedureLabel(p, true)).join(', '),
    a.procedures.join('|'),
    a.practitioner,
    a.status,
    a.notes,
    a.linkedVisitId,
  ]);

  const closedHeaders = ['ID', 'วันที่ปิดรับนัด', 'เหตุผล'];
  const closedRows = state.closedDates.map((c) => [c.id, c.date, c.reason]);

  const settingsHeaders = ['หัวข้อ', 'ค่าที่บันทึก'];
  const settingsRows = [
    ['clinicName', state.settings.clinicName || DEFAULT_CLINIC_NAME],
    ['defaultPractitioner', state.settings.defaultPractitioner || DEFAULT_TTM_PRACTITIONER],
    ['departmentKeywords', state.settings.departmentKeywords.join('|')],
    ['seededSampleData', state.settings.seededSampleData ? 'true' : 'false'],
    ['lastBackupAt', new Date().toISOString()],
    ['totalVisits', String(state.visits.length)],
    ['totalAppointments', String(state.appointments.length)],
    ['totalClosedDates', String(state.closedDates.length)],
  ];

  return {
    visits: [visitHeaders, ...visitRows],
    appointments: [apptHeaders, ...apptRows],
    closedDates: [closedHeaders, ...closedRows],
    settings: [settingsHeaders, ...settingsRows],
  };
}

function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export async function backupClinicToGoogleSheets(
  state: LocalClinicState,
  accessToken: string,
  targetSpreadsheetId?: string,
): Promise<GoogleSheetsLinkMeta> {
  const requiredTabNames = [
    SHEET_TABS.visits,
    SHEET_TABS.appointments,
    SHEET_TABS.closedDates,
    SHEET_TABS.settings,
  ];

  let spreadsheetId = targetSpreadsheetId?.trim() || '';
  let spreadsheetTitle = `${state.settings.clinicName || DEFAULT_CLINIC_NAME} — สำรองข้อมูล (${getTodayISO()})`;
  let spreadsheetUrl = '';
  let sheetIdByTitle = new Map<string, number>();

  if (!spreadsheetId) {
    const created = await sheetsFetch<SheetMetadataResponse>(
      'https://sheets.googleapis.com/v4/spreadsheets',
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          properties: {
            title: spreadsheetTitle,
            locale: 'th_TH',
            timeZone: 'Asia/Bangkok',
          },
          sheets: requiredTabNames.map((title) => ({
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          })),
        }),
      },
    );

    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl =
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    spreadsheetTitle = created.properties?.title || spreadsheetTitle;
    for (const sheet of created.sheets ?? []) {
      if (sheet.properties?.title && typeof sheet.properties.sheetId === 'number') {
        sheetIdByTitle.set(sheet.properties.title, sheet.properties.sheetId);
      }
    }
  } else {
    // Always fetch metadata first — never assume existing tab names
    const meta = await sheetsFetch<SheetMetadataResponse>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId,
      )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
      accessToken,
    );

    spreadsheetUrl =
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    spreadsheetTitle = meta.properties?.title || spreadsheetTitle;

    for (const sheet of meta.sheets ?? []) {
      if (sheet.properties?.title && typeof sheet.properties.sheetId === 'number') {
        sheetIdByTitle.set(sheet.properties.title, sheet.properties.sheetId);
      }
    }

    const missingTabs = requiredTabNames.filter((name) => !sheetIdByTitle.has(name));
    if (missingTabs.length > 0) {
      const addRes = await sheetsFetch<{
        replies?: { addSheet?: { properties?: { sheetId?: number; title?: string } } }[];
      }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId,
        )}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: missingTabs.map((title) => ({
              addSheet: {
                properties: {
                  title,
                  gridProperties: { frozenRowCount: 1 },
                },
              },
            })),
          }),
        },
      );
      for (const reply of addRes.replies ?? []) {
        const props = reply.addSheet?.properties;
        if (props?.title && typeof props.sheetId === 'number') {
          sheetIdByTitle.set(props.title, props.sheetId);
        }
      }
    }

    // Clear existing contents of our 4 backup tabs before writing fresh snapshot
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId,
      )}/values:batchClear`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          ranges: requiredTabNames.map((name) => `${quoteSheetName(name)}!A:Z`),
        }),
      },
    );
  }

  const rows = buildSheetRows(state);

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${quoteSheetName(SHEET_TABS.visits)}!A1`,
            values: rows.visits,
          },
          {
            range: `${quoteSheetName(SHEET_TABS.appointments)}!A1`,
            values: rows.appointments,
          },
          {
            range: `${quoteSheetName(SHEET_TABS.closedDates)}!A1`,
            values: rows.closedDates,
          },
          {
            range: `${quoteSheetName(SHEET_TABS.settings)}!A1`,
            values: rows.settings,
          },
        ],
      }),
    },
  );

  // Format header rows cleanly (bold + soft lavender tint)
  const formatRequests = requiredTabNames
    .map((name) => sheetIdByTitle.get(name))
    .filter((id): id is number => typeof id === 'number')
    .map((sheetId) => ({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.91, green: 0.89, blue: 0.99 },
            textFormat: { bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    }));

  if (formatRequests.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId,
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      },
    ).catch(() => {
      // Non-critical styling failure should not fail backup
    });
  }

  const resultMeta: GoogleSheetsLinkMeta = {
    spreadsheetId,
    spreadsheetUrl,
    spreadsheetTitle,
    lastBackupAt: new Date().toISOString(),
  };
  saveGoogleSheetsMeta(resultMeta);
  return resultMeta;
}

const VALID_COVERAGES = new Set<CoverageType>([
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
const VALID_VISIT_SOURCE = new Set<VisitSource>([
  'manual',
  'his_import',
  'appointment',
]);
const VALID_APPT_STATUS = new Set<AppointmentStatus>([
  'scheduled',
  'confirmed',
  'arrived',
  'missed',
  'cancelled',
]);

function cell(row: string[], index: number): string {
  return typeof row[index] === 'string' ? row[index].trim() : '';
}

export async function fetchClinicBackupFromGoogleSheets(
  spreadsheetId: string,
  accessToken: string,
): Promise<{
  state: LocalClinicState;
  meta: GoogleSheetsLinkMeta;
}> {
  const metaRes = await sheetsFetch<SheetMetadataResponse>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken,
  );

  const existingTitles = new Set(
    (metaRes.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  );

  const tabsToRead = [
    SHEET_TABS.visits,
    SHEET_TABS.appointments,
    SHEET_TABS.closedDates,
    SHEET_TABS.settings,
  ].filter((t) => existingTitles.has(t));

  if (tabsToRead.length === 0) {
    throw new Error(
      'ไม่พบแผ่นงานสำรองข้อมูลของระบบ LAZY ใน Google Sheet นี้ (ต้องมีแท็บ "ทะเบียนผู้รับบริการ" หรือ "ตารางนัดหมาย")',
    );
  }

  const params = new URLSearchParams();
  for (const tab of tabsToRead) {
    params.append('ranges', `${quoteSheetName(tab)}!A1:Q5000`);
  }

  const valuesRes = await sheetsFetch<{
    valueRanges?: { range?: string; values?: string[][] }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values:batchGet?${params.toString()}`,
    accessToken,
  );

  const rowsByTab = new Map<string, string[][]>();
  (valuesRes.valueRanges ?? []).forEach((vr, idx) => {
    const tabName = tabsToRead[idx];
    if (tabName) {
      rowsByTab.set(tabName, vr.values ?? []);
    }
  });

  const now = Timestamp.fromMillis(Date.now());

  const visitsRaw = (rowsByTab.get(SHEET_TABS.visits) ?? []).slice(1);
  const visits: VisitRecord[] = visitsRaw
    .filter((r) => r.some((val) => val && val.trim()))
    .map((r) => {
      const covRaw = cell(r, 7) as CoverageType;
      const statusRaw = cell(r, 13) as VisitStatus;
      const sourceRaw = cell(r, 14) as VisitSource;
      const procCodes = cell(r, 9)
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      const feeNum = Number(cell(r, 12).replace(/,/g, ''));

      return {
        id: cell(r, 0) || sanitizeId('visit'),
        ownerId: LOCAL_OWNER_ID,
        visitDate: cell(r, 1),
        visitTime: cell(r, 2) || '09:00',
        hn: cell(r, 3),
        patientName: cell(r, 4),
        phone: cell(r, 5),
        coverageType: VALID_COVERAGES.has(covRaw) ? covRaw : 'UC',
        procedures: procCodes.length > 0 ? procCodes : ['MASSAGE'],
        diagnosis: cell(r, 10),
        practitioner: cell(r, 11) || DEFAULT_TTM_PRACTITIONER,
        feeAmount: Number.isFinite(feeNum) && feeNum >= 0 ? feeNum : 0,
        status: VALID_VISIT_STATUS.has(statusRaw) ? statusRaw : 'completed',
        source: VALID_VISIT_SOURCE.has(sourceRaw) ? sourceRaw : 'manual',
        hisDepartment: cell(r, 15) || 'คลินิกแพทย์แผนไทย',
        notes: cell(r, 16),
        createdAt: now,
        updatedAt: now,
      };
    });

  const apptsRaw = (rowsByTab.get(SHEET_TABS.appointments) ?? []).slice(1);
  const appointments: AppointmentRecord[] = apptsRaw
    .filter((r) => r.some((val) => val && val.trim()))
    .map((r) => {
      const covRaw = cell(r, 7) as CoverageType;
      const statusRaw = cell(r, 11) as AppointmentStatus;
      const procCodes = cell(r, 9)
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);

      return {
        id: cell(r, 0) || sanitizeId('appt'),
        ownerId: LOCAL_OWNER_ID,
        appointmentDate: cell(r, 1),
        appointmentTime: cell(r, 2) || '09:30',
        hn: cell(r, 3),
        patientName: cell(r, 4),
        phone: cell(r, 5),
        coverageType: VALID_COVERAGES.has(covRaw) ? covRaw : 'UC',
        procedures: procCodes.length > 0 ? procCodes : ['MASSAGE'],
        practitioner: cell(r, 10) || DEFAULT_TTM_PRACTITIONER,
        status: VALID_APPT_STATUS.has(statusRaw) ? statusRaw : 'scheduled',
        notes: cell(r, 12),
        linkedVisitId: cell(r, 13),
        createdAt: now,
        updatedAt: now,
      };
    });

  const closedRaw = (rowsByTab.get(SHEET_TABS.closedDates) ?? []).slice(1);
  const closedDates: ClosedAppointmentDate[] = closedRaw
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(cell(r, 1)))
    .map((r) => {
      const dateStr = cell(r, 1);
      return {
        id: cell(r, 0) || buildLocalClosedDateDocId(dateStr),
        ownerId: LOCAL_OWNER_ID,
        date: dateStr,
        reason: cell(r, 2),
        createdAt: now,
        updatedAt: now,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const settingsMap = new Map<string, string>();
  for (const r of (rowsByTab.get(SHEET_TABS.settings) ?? []).slice(1)) {
    const k = cell(r, 0);
    if (k) settingsMap.set(k, cell(r, 1));
  }

  const parsedKeywords = (settingsMap.get('departmentKeywords') || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  const state: LocalClinicState = {
    visits,
    appointments,
    closedDates,
    importLogs: [],
    settings: {
      ownerId: LOCAL_OWNER_ID,
      clinicName: settingsMap.get('clinicName') || DEFAULT_CLINIC_NAME,
      defaultPractitioner:
        settingsMap.get('defaultPractitioner') || DEFAULT_TTM_PRACTITIONER,
      departmentKeywords:
        parsedKeywords.length > 0 ? parsedKeywords : [...DEFAULT_HIS_KEYWORDS],
      seededSampleData: settingsMap.get('seededSampleData') === 'true',
      createdAt: now,
      updatedAt: now,
    },
  };

  const meta: GoogleSheetsLinkMeta = {
    spreadsheetId,
    spreadsheetUrl:
      metaRes.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    spreadsheetTitle: metaRes.properties?.title || 'LAZY แพทย์แผนไทย — สำรองข้อมูล',
    lastBackupAt: settingsMap.get('lastBackupAt') || undefined,
  };

  return { state, meta };
}

export function computeClinicFingerprint(state: LocalClinicState): string {
  const visitsKey = [...state.visits]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((v) =>
      [
        v.id,
        v.visitDate,
        v.visitTime,
        v.hn,
        v.patientName,
        v.phone,
        v.coverageType,
        v.procedures.join('|'),
        v.diagnosis,
        v.practitioner,
        String(v.feeAmount),
        v.status,
        v.source,
        v.hisDepartment,
        v.notes,
      ].join('\u001f'),
    )
    .join('\u001e');

  const apptsKey = [...state.appointments]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a) =>
      [
        a.id,
        a.appointmentDate,
        a.appointmentTime,
        a.hn,
        a.patientName,
        a.phone,
        a.coverageType,
        a.procedures.join('|'),
        a.practitioner,
        a.status,
        a.notes,
        a.linkedVisitId,
      ].join('\u001f'),
    )
    .join('\u001e');

  const closedKey = [...state.closedDates]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => [c.id, c.date, c.reason].join('\u001f'))
    .join('\u001e');

  const settingsKey = [
    state.settings.clinicName,
    state.settings.defaultPractitioner,
    state.settings.departmentKeywords.join('|'),
    state.settings.seededSampleData ? '1' : '0',
  ].join('\u001f');

  return `${visitsKey}###${apptsKey}###${closedKey}###${settingsKey}`;
}
