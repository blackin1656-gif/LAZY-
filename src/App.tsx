import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Database,
  Download,
  FileSpreadsheet,
  History,
  LayoutTemplate,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AppointmentRecord,
  ClosedAppointmentDate,
  RawHisRow,
  VisitRecord,
  VisitStatus,
} from './types/clinic';
import { DEFAULT_HIS_KEYWORDS, DEFAULT_TTM_PRACTITIONER } from './types/clinic';
import {
  addLocalClinicPractitioner,
  buildLocalClosedDateDocId,
  checkInLocalAppointmentToVisit,
  createLocalAppointment,
  createLocalVisit,
  DEFAULT_CLINIC_NAME,
  deleteLocalAppointment,
  deleteLocalVisit,
  exportLocalClinicBackupJson,
  importLocalHisRows,
  loadLocalClinicState,
  loadLocalSampleClinicData,
  LOCAL_STORAGE_KEY,
  parseLocalClinicBackupJson,
  purgeLocalClinicData,
  reopenLocalAppointmentDate,
  saveLocalClinicSettings,
  saveLocalClinicState,
  saveLocalClosedDates,
  updateLocalAppointment,
  updateLocalVisit,
  type LocalClinicState,
  type RetentionPurgeOptions,
} from './lib/localClinicStore';
import {
  formatThaiDate,
  getThaiFiscalYearCE,
  getThaiFiscalYearRange,
  getTodayISO,
  shiftDateISO,
} from './lib/dateUtils';
import type { AppointmentInput, VisitInput } from './lib/validation';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DailyVisitsView } from './components/DailyVisitsView';
import { AppointmentsView } from './components/AppointmentsView';
import { HisImportView } from './components/HisImportView';
import { HistorySearchView } from './components/HistorySearchView';
import { MonthlyReportView } from './components/MonthlyReportView';
import { VisitModal } from './components/VisitModal';
import { AppointmentModal, type AppointmentPrefill } from './components/AppointmentModal';
import { PatientTimelineDrawer } from './components/PatientTimelineDrawer';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GoogleSheetsBackupModal } from './components/GoogleSheetsBackupModal';
import { DataRetentionModal } from './components/DataRetentionModal';
import { useGoogleSheetsSync } from './hooks/useGoogleSheetsSync';
import { ThemeProvider } from './lib/theme';
import { ThemeSwitcher } from './components/ThemeSwitcher';

const FALLBACK_AVATAR = '/src/assets/images/practitioner_avatar_1797904740173.jpg';
const BRAND_LOGO_URL = '/assets/aistudio/LAZY_______bad81d33.png';
const LEGACY_DEFAULT_CLINIC_NAME = 'กลุ่มงานแพทย์แผนไทย ปราณเวช';

const NAV_ITEMS: {
  key: ActiveTab;
  label: string;
  breadcrumb: string;
  icon: typeof ClipboardList;
}[] = [
  {
    key: 'visits',
    label: 'ผู้รับบริการรายวัน',
    breadcrumb: 'ทะเบียนผู้รับบริการรายวัน',
    icon: ClipboardList,
  },
  {
    key: 'appointments',
    label: 'ตารางนัดหมาย',
    breadcrumb: 'ตารางนัดหมายผู้ป่วย',
    icon: CalendarDays,
  },
  {
    key: 'his_import',
    label: 'ดึงข้อมูล HIS / OPD',
    breadcrumb: 'ดึงผู้ป่วยแผนไทยจากระบบปกติ',
    icon: Database,
  },
  {
    key: 'history',
    label: 'ค้นหาประวัติย้อนหลัง',
    breadcrumb: 'ค้นหาประวัติย้อนหลัง',
    icon: History,
  },
  {
    key: 'reports',
    label: 'รายงานสถิติประจำเดือน',
    breadcrumb: 'รายงานสถิติประจำเดือน',
    icon: BarChart3,
  },
];

function ClinicWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('visits');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showLandingPreview, setShowLandingPreview] = useState(false);
  const [selectedDate, setSelectedDate] = useState(getTodayISO());

  const [clinicStore, setClinicStore] = useState<LocalClinicState>(() => loadLocalClinicState());
  const [loadingSample, setLoadingSample] = useState(false);

  const { visits, appointments, closedDates, importLogs, settings } = clinicStore;
  const loadingData = false;

  const commitStoreUpdate = (updater: (prev: LocalClinicState) => LocalClinicState) => {
    setClinicStore((prev) => {
      const next = updater(prev);
      saveLocalClinicState(next);
      return next;
    });
  };

  // Modals & Drawers
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState<VisitRecord | null>(null);

  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<AppointmentRecord | null>(null);
  const [apptPrefill, setApptPrefill] = useState<AppointmentPrefill | null>(null);
  const [apptDefaultDate, setApptDefaultDate] = useState(getTodayISO());
  const [lastSavedApptSignal, setLastSavedApptSignal] = useState<{
    date: string;
    seq: number;
  } | null>(null);

  const [selectedPatientHn, setSelectedPatientHn] = useState<string | null>(null);

  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [retentionModalOpen, setRetentionModalOpen] = useState(false);
  const defaultRetentionFyBE = useMemo(() => {
    const currentFyCE = getThaiFiscalYearCE(getTodayISO()) ?? new Date().getFullYear();
    return currentFyCE - 1 + 543;
  }, []);
  const [retentionTargetFyBEInput, setRetentionTargetFyBEInput] = useState<string>(() =>
    String(defaultRetentionFyBE),
  );
  const parsedRetentionFyBE = useMemo(() => {
    const num = Number(retentionTargetFyBEInput.trim());
    if (Number.isInteger(num) && num >= 2500 && num <= 2700) return num;
    return defaultRetentionFyBE;
  }, [retentionTargetFyBEInput, defaultRetentionFyBE]);
  const [clinicNameInput, setClinicNameInput] = useState('');
  const [practitionerInput, setPractitionerInput] = useState('');
  const [practitionersListInput, setPractitionersListInput] = useState<string[]>([]);
  const [newSettingsPractitionerInput, setNewSettingsPractitionerInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    undoLabel?: string;
    onUndo?: () => Promise<void>;
  } | null>(null);
  const [undoingToast, setUndoingToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const showToast = useCallback(
    (message: string, undo?: { label?: string; action: () => Promise<void> }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        message,
        undoLabel: undo ? undo.label ?? 'เลิกทำ' : undefined,
        onUndo: undo?.action,
      });
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast(null);
          toastTimerRef.current = null;
        },
        undo ? 6500 : 3400,
      );
    },
    [],
  );

  const applyRemoteClinicState = useCallback((remoteState: LocalClinicState) => {
    saveLocalClinicState(remoteState);
    setClinicStore(remoteState);
  }, []);

  const notifyFromSync = useCallback(
    (msg: string) => {
      showToast(msg);
    },
    [showToast],
  );

  const sheetsSync = useGoogleSheetsSync(clinicStore, applyRemoteClinicState, notifyFromSync);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_STORAGE_KEY) {
        setClinicStore(loadLocalClinicState());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const closedDatesMap = useMemo(() => {
    const map = new Map<string, ClosedAppointmentDate>();
    for (const item of closedDates) {
      map.set(item.date, item);
    }
    return map;
  }, [closedDates]);

  const existingPatients = useMemo<AppointmentPrefill[]>(() => {
    const combined: { sortKey: string; item: AppointmentPrefill }[] = [];

    for (const v of visits) {
      if (!v.patientName.trim() && !v.hn.trim() && !v.phone.trim()) continue;
      combined.push({
        sortKey: `${v.visitDate} ${v.visitTime}`,
        item: {
          hn: v.hn,
          patientName: v.patientName,
          phone: v.phone,
          coverageType: v.coverageType,
          procedures: v.procedures,
          practitioner: v.practitioner,
          appointmentTime: v.visitTime || '09:00',
          notes: '',
        },
      });
    }

    for (const a of appointments) {
      if (!a.patientName.trim() && !a.hn.trim() && !a.phone.trim()) continue;
      combined.push({
        sortKey: `${a.appointmentDate} ${a.appointmentTime}`,
        item: {
          hn: a.hn,
          patientName: a.patientName,
          phone: a.phone,
          coverageType: a.coverageType,
          procedures: a.procedures,
          practitioner: a.practitioner,
          appointmentTime: a.appointmentTime || '09:00',
          notes: a.notes,
        },
      });
    }

    combined.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

    const seen = new Set<string>();
    const unique: AppointmentPrefill[] = [];
    for (const entry of combined) {
      const key = entry.item.hn.trim()
        ? `hn:${entry.item.hn.trim().toLowerCase()}`
        : `name:${entry.item.patientName.trim().toLowerCase()}|${entry.item.phone.trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(entry.item);
    }
    return unique;
  }, [visits, appointments]);

  const availablePractitioners = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const candidates = [
      settings?.defaultPractitioner || DEFAULT_TTM_PRACTITIONER,
      ...(settings?.practitioners ?? []),
      ...appointments.map((a) => a.practitioner),
      ...visits.map((v) => v.practitioner),
    ];
    for (const raw of candidates) {
      const cleaned = (raw || '').trim();
      if (!cleaned) continue;
      const key = cleaned.replace(/\s+/g, ' ').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(cleaned);
    }
    return list;
  }, [settings?.defaultPractitioner, settings?.practitioners, appointments, visits]);

  if (showLandingPreview) {
    return (
      <AuthGate
        isPreviewMode
        onReturnToWorkspace={() => setShowLandingPreview(false)}
      />
    );
  }

  const clinicName =
    !settings?.clinicName || settings.clinicName === LEGACY_DEFAULT_CLINIC_NAME
      ? DEFAULT_CLINIC_NAME
      : settings.clinicName;
  const defaultPractitioner =
    settings?.defaultPractitioner || DEFAULT_TTM_PRACTITIONER;
  const departmentKeywords = settings?.departmentKeywords?.length
    ? settings.departmentKeywords
    : DEFAULT_HIS_KEYWORDS;

  const handleSaveVisit = async (input: VisitInput, visitId?: string) => {
    if (visitId) {
      const { source: _ignored, ...rest } = input;
      commitStoreUpdate((prev) => updateLocalVisit(prev, visitId, rest));
      showToast('บันทึกการแก้ไขข้อมูลผู้รับบริการเรียบร้อยแล้ว');
    } else {
      commitStoreUpdate((prev) => createLocalVisit(prev, input).nextState);
      showToast('ลงทะเบียนผู้รับบริการเรียบร้อยแล้ว');
    }
  };

  const handleDeleteVisit = async (visit: VisitRecord) => {
    const labelName = visit.patientName || visit.hn || 'ผู้รับบริการไม่ระบุชื่อ';
    const datePart = `${formatThaiDate(visit.visitDate)}${visit.visitTime ? ` เวลา ${visit.visitTime}` : ''}`;
    setPendingConfirm({
      title: `ลบรายการรับบริการของ "${labelName}"?`,
      description: `รายการวันที่ ${datePart} จะถูกลบออกจากทะเบียนผู้รับบริการ หากลบผิดสามารถกด "เลิกทำ" ที่แถบแจ้งเตือนเพื่อกู้คืนได้ทันที`,
      confirmLabel: 'ลบรายการนี้',
      tone: 'danger',
      onConfirm: async () => {
        commitStoreUpdate((prev) => deleteLocalVisit(prev, visit.id));
        showToast(`ลบรายการของ ${labelName} แล้ว`, {
          label: 'เลิกทำ',
          action: async () => {
            commitStoreUpdate(
              (prev) =>
                createLocalVisit(prev, {
                  hn: visit.hn,
                  patientName: visit.patientName,
                  phone: visit.phone,
                  visitDate: visit.visitDate,
                  visitTime: visit.visitTime,
                  coverageType: visit.coverageType,
                  procedures: visit.procedures,
                  diagnosis: visit.diagnosis,
                  practitioner: visit.practitioner,
                  feeAmount: visit.feeAmount,
                  status: visit.status,
                  source: visit.source,
                  hisDepartment: visit.hisDepartment,
                  notes: visit.notes,
                }).nextState,
            );
            showToast(`กู้คืนรายการของ ${labelName} เรียบร้อยแล้ว`);
          },
        });
      },
    });
  };

  const handleQuickStatusChange = async (visit: VisitRecord, nextStatus: VisitStatus) => {
    const previousStatus = visit.status;
    const applyStatus = async (targetStatus: VisitStatus) => {
      commitStoreUpdate((prev) =>
        updateLocalVisit(prev, visit.id, {
          hn: visit.hn,
          patientName: visit.patientName,
          phone: visit.phone,
          visitDate: visit.visitDate,
          visitTime: visit.visitTime,
          coverageType: visit.coverageType,
          procedures: visit.procedures,
          diagnosis: visit.diagnosis,
          practitioner: visit.practitioner,
          feeAmount: visit.feeAmount,
          status: targetStatus,
          hisDepartment: visit.hisDepartment,
          notes: visit.notes,
        }),
      );
    };

    if (nextStatus === 'cancelled') {
      const labelName = visit.patientName || visit.hn || 'ผู้รับบริการไม่ระบุชื่อ';
      setPendingConfirm({
        title: `ยืนยันการยกเลิกรายการของ "${labelName}"?`,
        description:
          'เมื่อเปลี่ยนสถานะเป็น "ยกเลิก" แล้ว รายการนี้จะถูกแยกออกจากยอดสรุปสถิติและไม่สามารถแก้ไขต่อได้',
        confirmLabel: 'ยืนยันยกเลิกรายการ',
        tone: 'warning',
        onConfirm: async () => {
          await applyStatus('cancelled');
          showToast(`ยกเลิกรายการของ ${labelName} เรียบร้อยแล้ว`);
        },
      });
      return;
    }

    await applyStatus(nextStatus);
    showToast('อัปเดตสถานะการรับบริการแล้ว', {
      label: 'เลิกทำ',
      action: async () => {
        await applyStatus(previousStatus);
        showToast('คืนค่าสถานะเดิมเรียบร้อยแล้ว');
      },
    });
  };

  const handleSaveAppointment = async (input: AppointmentInput, appointmentId?: string) => {
    if (appointmentId) {
      commitStoreUpdate((prev) => updateLocalAppointment(prev, appointmentId, input));
      showToast('บันทึกการแก้ไขตารางนัดหมายเรียบร้อยแล้ว');
    } else {
      commitStoreUpdate((prev) => createLocalAppointment(prev, input).nextState);
      showToast('สร้างนัดหมายผู้ป่วยใหม่เรียบร้อยแล้ว');
    }
    if (input.appointmentDate && /^\d{4}-\d{2}-\d{2}$/.test(input.appointmentDate.trim())) {
      const savedDate = input.appointmentDate.trim();
      setLastSavedApptSignal((prev) => ({
        date: savedDate,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  };

  const handleDeleteAppointment = async (appt: AppointmentRecord) => {
    const labelName = appt.patientName || appt.hn || 'ผู้ป่วยไม่ระบุชื่อ';
    const datePart = `${formatThaiDate(appt.appointmentDate)}${appt.appointmentTime ? ` เวลา ${appt.appointmentTime}` : ''}`;
    setPendingConfirm({
      title: `ลบนัดหมายของ "${labelName}"?`,
      description: `นัดหมายวันที่ ${datePart} จะถูกลบออกจากตารางนัด หากลบผิดสามารถกด "เลิกทำ" ที่แถบแจ้งเตือนเพื่อกู้คืนได้ทันที`,
      confirmLabel: 'ลบนัดหมายนี้',
      tone: 'danger',
      onConfirm: async () => {
        commitStoreUpdate((prev) => deleteLocalAppointment(prev, appt.id));
        showToast(`ลบนัดหมายของ ${labelName} แล้ว`, {
          label: 'เลิกทำ',
          action: async () => {
            commitStoreUpdate(
              (prev) =>
                createLocalAppointment(prev, {
                  hn: appt.hn,
                  patientName: appt.patientName,
                  phone: appt.phone,
                  appointmentDate: appt.appointmentDate,
                  appointmentTime: appt.appointmentTime,
                  coverageType: appt.coverageType,
                  procedures: appt.procedures,
                  practitioner: appt.practitioner,
                  status: appt.status,
                  notes: appt.notes,
                  linkedVisitId: appt.linkedVisitId,
                }).nextState,
            );
            showToast(`กู้คืนนัดหมายของ ${labelName} เรียบร้อยแล้ว`);
          },
        });
      },
    });
  };

  const handleCheckInAppointment = async (
    appt: AppointmentRecord,
    feeAmount: number,
    diagnosis: string,
  ) => {
    commitStoreUpdate(
      (prev) => checkInLocalAppointmentToVisit(prev, appt, feeAmount, diagnosis).nextState,
    );
    setSelectedDate(appt.appointmentDate);
    showToast(`ส่ง ${appt.patientName} เข้าคิวรับบริการเรียบร้อยแล้ว`);
  };

  const handleCloseAppointmentDates = async (dates: string[], reason: string) => {
    const uniqueDates = Array.from(new Set(dates)).sort();
    const isSingleNew = uniqueDates.length === 1 && !closedDatesMap.has(uniqueDates[0]);
    let savedCount = uniqueDates.length;
    commitStoreUpdate((prev) => {
      const res = saveLocalClosedDates(prev, uniqueDates, reason);
      savedCount = res.count;
      return res.nextState;
    });
    if (savedCount === 1) {
      const targetDate = uniqueDates[0];
      const docId = closedDatesMap.get(targetDate)?.id ?? buildLocalClosedDateDocId(targetDate);
      showToast(
        `ปิดรับนัดหมายวันที่ ${formatThaiDate(targetDate)} แล้ว`,
        isSingleNew
          ? {
              label: 'เลิกทำ',
              action: async () => {
                commitStoreUpdate((prev) => reopenLocalAppointmentDate(prev, docId));
                showToast(`เปิดรับนัดหมายวันที่ ${formatThaiDate(targetDate)} อีกครั้งแล้ว`);
              },
            }
          : undefined,
      );
    } else {
      showToast(`ปิดรับนัดหมายจำนวน ${savedCount} วันเรียบร้อยแล้ว`);
    }
  };

  const handleReopenAppointmentDate = async (record: ClosedAppointmentDate) => {
    commitStoreUpdate((prev) => reopenLocalAppointmentDate(prev, record.id));
    showToast(`เปิดรับนัดหมายวันที่ ${formatThaiDate(record.date)} แล้ว`, {
      label: 'เลิกทำ',
      action: async () => {
        commitStoreUpdate(
          (prev) => saveLocalClosedDates(prev, [record.date], record.reason).nextState,
        );
        showToast(`ปิดรับนัดหมายวันที่ ${formatThaiDate(record.date)} ตามเดิมแล้ว`);
      },
    });
  };

  const handleUpdateKeywords = async (keywords: string[]) => {
    commitStoreUpdate((prev) =>
      saveLocalClinicSettings(prev, {
        clinicName,
        defaultPractitioner,
        departmentKeywords: keywords,
        seededSampleData: Boolean(settings?.seededSampleData),
      }),
    );
    showToast('บันทึกคำค้นคัดกรองแผนกแพทย์แผนไทยแล้ว');
  };

  const handleImportHisRows = async (
    sourceName: string,
    totalRows: number,
    ttmMatchedRows: number,
    skippedDuplicates: number,
    selectedRows: RawHisRow[],
  ) => {
    let importedCount = 0;
    commitStoreUpdate((prev) => {
      const res = importLocalHisRows(
        prev,
        sourceName,
        totalRows,
        ttmMatchedRows,
        skippedDuplicates,
        selectedRows,
      );
      importedCount = res.importedCount;
      return res.nextState;
    });
    showToast(`นำเข้าผู้ป่วยแพทย์แผนไทย ${importedCount} รายการเรียบร้อยแล้ว`);
    return importedCount;
  };

  const handleLoadSampleData = async () => {
    setLoadingSample(true);
    try {
      commitStoreUpdate((prev) => loadLocalSampleClinicData(prev));
      showToast('โหลดข้อมูลตัวอย่างคลินิกเรียบร้อยแล้ว');
    } finally {
      setLoadingSample(false);
    }
  };

  const handleAddPractitioner = (name: string) => {
    const cleaned = name.trim();
    if (!cleaned) return;
    commitStoreUpdate((prev) => addLocalClinicPractitioner(prev, cleaned));
    showToast(`เพิ่มรายชื่อผู้นวด "${cleaned}" แล้ว`);
  };

  const openClinicSettings = () => {
    setClinicNameInput(clinicName);
    setPractitionerInput(defaultPractitioner);
    setPractitionersListInput(
      settings?.practitioners?.length ? [...settings.practitioners] : [...availablePractitioners],
    );
    setNewSettingsPractitionerInput('');
    setSettingsModalOpen(true);
  };

  const handleSaveClinicSettingsModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const pendingNew = newSettingsPractitionerInput.trim();
      const mergedPractitioners = pendingNew
        ? [...practitionersListInput, pendingNew]
        : practitionersListInput;
      commitStoreUpdate((prev) =>
        saveLocalClinicSettings(prev, {
          clinicName: clinicNameInput,
          defaultPractitioner: practitionerInput,
          practitioners: mergedPractitioners,
          departmentKeywords,
          seededSampleData: Boolean(settings?.seededSampleData),
        }),
      );
      setSettingsModalOpen(false);
      showToast('บันทึกข้อมูลหน่วยงานเรียบร้อยแล้ว');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDownloadBackup = () => {
    const json = exportLocalClinicBackupJson(clinicStore);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LAZY_Clinic_Backup_${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('ดาวน์โหลดไฟล์สำรองข้อมูล (JSON) เรียบร้อยแล้ว');
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseLocalClinicBackupJson(text);
      saveLocalClinicState(restored);
      setClinicStore(restored);
      setClinicNameInput(restored.settings.clinicName);
      setPractitionerInput(restored.settings.defaultPractitioner);
      setSettingsModalOpen(false);
      showToast(
        `กู้คืนข้อมูลสำเร็จ (${restored.visits.length} รายการรับบริการ, ${restored.appointments.length} นัดหมาย)`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์สำรองข้อมูลได้');
    }
  };

  const handleExecutePurge = (options: RetentionPurgeOptions) => {
    const previousSnapshot = clinicStore;
    const { nextState, removed } = purgeLocalClinicData(previousSnapshot, options);
    if (removed.total === 0) {
      showToast('ไม่พบข้อมูลที่ตรงตามเงื่อนไขสำหรับลบ');
      return;
    }
    saveLocalClinicState(nextState);
    setClinicStore(nextState);
    setRetentionModalOpen(false);
    showToast(`ลบ${removed.summaryLabel} จำนวน ${removed.total} รายการแล้ว`, {
      label: 'เลิกทำ',
      action: async () => {
        saveLocalClinicState(previousSnapshot);
        setClinicStore(previousSnapshot);
        showToast('กู้คืนข้อมูลก่อนการลบเรียบร้อยแล้ว');
      },
    });
  };

  const currentNav = NAV_ITEMS.find((item) => item.key === activeTab) ?? NAV_ITEMS[0];

  const openFollowUpFromRecord = (source: VisitRecord | AppointmentRecord) => {
    const baseDate =
      ('visitDate' in source ? source.visitDate : source.appointmentDate) || getTodayISO();
    const baseTime =
      ('visitTime' in source ? source.visitTime : source.appointmentTime) || '09:00';
    setEditingAppt(null);
    setApptPrefill({
      hn: source.hn,
      patientName: source.patientName,
      phone: source.phone,
      coverageType: source.coverageType,
      procedures: [...source.procedures],
      practitioner: source.practitioner || defaultPractitioner,
      appointmentDate: shiftDateISO(baseDate, 7),
      appointmentTime: baseTime,
      notes: source.notes,
      sourceDate: baseDate,
    });
    setApptModalOpen(true);
  };

  const handlePrimaryHeaderAction = () => {
    if (activeTab === 'appointments') {
      setEditingAppt(null);
      setApptPrefill(null);
      setApptDefaultDate(getTodayISO());
      setApptModalOpen(true);
    } else {
      setEditingVisit(null);
      setVisitModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen soft-pop-canvas flex text-[var(--ink-primary)] transition-colors duration-200">
      {/* Desktop Floating Soft-Pop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[276px] p-3.5 shrink-0 no-print sticky top-0 h-screen">
        <div className="flex-1 flex flex-col surface-card rounded-[28px] overflow-hidden">
          <div className="px-5 pt-5 pb-4 flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-[18px] bg-white border border-[var(--border-hairline)] flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
              <img
                src={BRAND_LOGO_URL}
                alt="โลโก้ LAZY แพทย์แผนไทย"
                className="w-full h-full object-contain scale-[1.32]"
              />
            </div>
            <div className="min-w-0">
              <span className="font-display text-xl font-extrabold text-[var(--ink-primary)] tracking-[-0.02em] block leading-tight truncate">
                LAZY
              </span>
              <span className="text-xs font-semibold text-[var(--ink-subtle)] block truncate mt-0.5">
                แพทย์แผนไทย
              </span>
            </div>
          </div>

          <nav className="flex-1 px-3 py-2 space-y-1.5 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`tactile-press w-full flex items-center gap-3 px-4 py-3 rounded-full text-sm whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] font-semibold shadow-sm'
                      : 'text-[var(--ink-muted)] font-medium hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      active ? 'text-[var(--bento-pill-fg)]' : 'text-[var(--ink-subtle)]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-3.5 border-t border-[var(--border-subtle)] space-y-3">
            <ThemeSwitcher variant="compact" />

            <div className="flex items-center gap-3 p-2 rounded-2xl bg-[var(--bento-cloud)]">
              {!avatarFailed ? (
                <img
                  src={FALLBACK_AVATAR}
                  alt={defaultPractitioner}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-9 h-9 rounded-full object-cover border-2 border-[var(--surface-card)] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[var(--bento-lavender)] text-[var(--bento-ink)] flex items-center justify-center text-xs font-bold shrink-0">
                  L
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                  {defaultPractitioner}
                </p>
                <p className="text-[11px] text-[var(--ink-subtle)] truncate">{clinicName}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSheetsModalOpen(true)}
              className="tactile-press w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-[#14532D] dark:text-[#ECFDF5] bg-[var(--bento-mint)]/80 hover:bg-[var(--bento-mint)] rounded-full cursor-pointer transition-colors"
            >
              {sheetsSync.realtimeEnabled && sheetsSync.syncPhase === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              {sheetsSync.realtimeEnabled
                ? 'ซิงค์ Google Sheets อัตโนมัติ'
                : 'ซิงค์ / สำรอง Google Sheets'}
            </button>

            <button
              type="button"
              onClick={() => setShowLandingPreview(true)}
              className="tactile-press w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--bento-lavender-soft)] hover:bg-[var(--bento-lavender)] rounded-full cursor-pointer transition-colors"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[var(--accent)]" />
              หน้าแนะนำระบบ LAZY
            </button>

            <button
              type="button"
              onClick={openClinicSettings}
              className="tactile-press w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)] rounded-full cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              ตั้งค่าคลินิก & สำรองข้อมูล
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/45 backdrop-blur-[3px] flex p-3 motion-backdrop-enter">
          <div className="w-72 surface-card rounded-[28px] h-full flex flex-col shadow-2xl overflow-hidden motion-drawer-left">
            <div className="h-[72px] px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-[15px] bg-white border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                  <img
                    src={BRAND_LOGO_URL}
                    alt="โลโก้ LAZY แพทย์แผนไทย"
                    className="w-full h-full object-contain scale-[1.32]"
                  />
                </div>
                <div className="min-w-0">
                  <span className="font-display text-lg font-extrabold text-[var(--ink-primary)] block leading-tight">
                    LAZY
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--ink-subtle)] block leading-tight mt-0.5">
                    แพทย์แผนไทย
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="ปิดเมนู"
                className="w-9 h-9 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-full text-sm font-semibold ${
                      active
                        ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-sm'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[var(--bento-pill-fg)]' : 'text-[var(--ink-subtle)]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[var(--border-subtle)] space-y-2.5">
              <ThemeSwitcher variant="compact" />
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setSheetsModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-[#14532D] dark:text-[#ECFDF5] bg-[var(--bento-mint)]/85 rounded-full"
              >
                {sheetsSync.realtimeEnabled && sheetsSync.syncPhase === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                {sheetsSync.realtimeEnabled
                  ? 'ซิงค์ Google Sheets อัตโนมัติ'
                  : 'ซิงค์ / สำรอง Google Sheets'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShowLandingPreview(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--bento-lavender-soft)] rounded-full"
              >
                <LayoutTemplate className="w-3.5 h-3.5 text-[var(--accent)]" />
                หน้าแนะนำระบบ LAZY
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  openClinicSettings();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] bg-[var(--surface-subtle)] rounded-full"
              >
                <Settings className="w-3.5 h-3.5" />
                ตั้งค่าคลินิก & สำรองข้อมูล
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Floating Soft-Pop Pill Top Bar */}
        <div className="sticky top-0 z-30 px-4 sm:px-8 pt-3.5 pb-1 no-print">
          <header className="max-w-[1360px] mx-auto h-15 surface-card bg-[var(--surface-card)]/90 backdrop-blur-md rounded-full px-3 sm:px-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="เปิดเมนูนำทาง"
                className="lg:hidden inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[var(--bento-cloud)] text-xs font-semibold text-[var(--ink-primary)]"
              >
                <Menu className="w-4 h-4" />
                <span>เมนู</span>
              </button>
              <div className="lg:hidden w-9 h-9 rounded-[12px] bg-white border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                <img
                  src={BRAND_LOGO_URL}
                  alt="โลโก้ LAZY แพทย์แผนไทย"
                  className="w-full h-full object-contain scale-[1.34]"
                />
              </div>
              <div className="flex items-center gap-2 text-sm min-w-0 pl-1">
                <span className="hidden sm:inline text-xs font-medium text-[var(--ink-subtle)] truncate max-w-[220px]">
                  {clinicName}
                </span>
                <span className="hidden sm:inline text-[var(--border-hairline)]" aria-hidden="true">
                  /
                </span>
                <span className="font-display font-bold text-[var(--ink-primary)] truncate">
                  {currentNav.breadcrumb}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrimaryHeaderAction}
              className="bento-pill-primary inline-flex items-center gap-1.5 px-4 sm:px-5 h-10 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>
                {activeTab === 'appointments' ? 'เพิ่มนัดหมายใหม่' : 'ลงทะเบียนผู้รับบริการ'}
              </span>
            </button>
          </header>
        </div>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="motion-toast-enter fixed bottom-5 right-5 z-50 bg-[#111216] text-white text-xs font-semibold px-5 py-3 rounded-full shadow-2xl border border-white/10 flex items-center gap-3 no-print"
          >
            <span>{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                disabled={undoingToast}
                onClick={async () => {
                  const fn = toast.onUndo;
                  if (!fn) return;
                  if (toastTimerRef.current !== null) {
                    window.clearTimeout(toastTimerRef.current);
                    toastTimerRef.current = null;
                  }
                  setUndoingToast(true);
                  try {
                    await fn();
                  } finally {
                    setUndoingToast(false);
                  }
                }}
                className="tactile-press inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--bento-lavender)] text-[#111216] font-bold cursor-pointer disabled:opacity-60"
              >
                <RotateCcw className="w-3 h-3" />
                {undoingToast ? 'กำลังกู้คืน...' : toast.undoLabel || 'เลิกทำ'}
              </button>
            )}
          </div>
        )}

        <main className="flex-1 px-4 sm:px-8 py-5 sm:py-6 max-w-[1360px] w-full mx-auto">
          <div key={activeTab} className="motion-view-enter">
          {activeTab === 'visits' && (
            <DailyVisitsView
              visits={visits}
              appointments={appointments}
              loading={loadingData}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              onOpenNewVisit={() => {
                setEditingVisit(null);
                setVisitModalOpen(true);
              }}
              onEditVisit={(v) => {
                setEditingVisit(v);
                setVisitModalOpen(true);
              }}
              onScheduleFollowUp={openFollowUpFromRecord}
              onDeleteVisit={handleDeleteVisit}
              onQuickStatusChange={handleQuickStatusChange}
              onSelectPatientHn={(hn) => setSelectedPatientHn(hn)}
              onGoToAppointments={() => setActiveTab('appointments')}
              canLoadSample={visits.length === 0 && !settings?.seededSampleData}
              loadingSample={loadingSample}
              onLoadSampleData={handleLoadSampleData}
            />
          )}

          {activeTab === 'appointments' && (
            <AppointmentsView
              appointments={appointments}
              closedDates={closedDates}
              loading={loadingData}
              lastSavedAppointmentSignal={lastSavedApptSignal}
              onOpenNewAppointment={(date) => {
                setEditingAppt(null);
                setApptPrefill(null);
                setApptDefaultDate(date || getTodayISO());
                setApptModalOpen(true);
              }}
              onEditAppointment={(a) => {
                setEditingAppt(a);
                setApptPrefill(null);
                setApptModalOpen(true);
              }}
              onDuplicateNextAppointment={openFollowUpFromRecord}
              onDeleteAppointment={handleDeleteAppointment}
              onCheckInAppointment={handleCheckInAppointment}
              onCloseAppointmentDates={handleCloseAppointmentDates}
              onReopenAppointmentDate={handleReopenAppointmentDate}
              onSelectPatientHn={(hn) => setSelectedPatientHn(hn)}
            />
          )}

          {activeTab === 'his_import' && (
            <HisImportView
              existingVisits={visits}
              importLogs={importLogs}
              departmentKeywords={departmentKeywords}
              defaultPractitioner={defaultPractitioner}
              onUpdateKeywords={handleUpdateKeywords}
              onImportRows={handleImportHisRows}
            />
          )}

          {activeTab === 'history' && (
            <HistorySearchView
              visits={visits}
              loading={loadingData}
              onSelectPatientHn={(hn) => setSelectedPatientHn(hn)}
              onEditVisit={(v) => {
                setEditingVisit(v);
                setVisitModalOpen(true);
              }}
              onScheduleFollowUp={openFollowUpFromRecord}
            />
          )}

          {activeTab === 'reports' && (
            <MonthlyReportView
              visits={visits}
              appointments={appointments}
              clinicName={clinicName}
            />
          )}
          </div>
        </main>
      </div>

      {/* Modals & Drawers */}
      <VisitModal
        open={visitModalOpen}
        editingVisit={editingVisit}
        defaultDate={selectedDate}
        defaultPractitioner={defaultPractitioner}
        onClose={() => {
          setVisitModalOpen(false);
          setEditingVisit(null);
        }}
        onSave={handleSaveVisit}
      />

      <AppointmentModal
        open={apptModalOpen}
        editingAppointment={editingAppt}
        prefillAppointment={apptPrefill}
        existingPatients={existingPatients}
        existingAppointments={appointments}
        availablePractitioners={availablePractitioners}
        closedDatesMap={closedDatesMap}
        defaultDate={apptDefaultDate}
        defaultPractitioner={defaultPractitioner}
        onAddPractitioner={handleAddPractitioner}
        onClose={() => {
          setApptModalOpen(false);
          setEditingAppt(null);
          setApptPrefill(null);
        }}
        onSave={handleSaveAppointment}
      />

      <PatientTimelineDrawer
        selectedHn={selectedPatientHn}
        visits={visits}
        appointments={appointments}
        onClose={() => setSelectedPatientHn(null)}
        onEditVisit={(v) => {
          setSelectedPatientHn(null);
          setEditingVisit(v);
          setVisitModalOpen(true);
        }}
        onEditAppointment={(a) => {
          setSelectedPatientHn(null);
          setEditingAppt(a);
          setApptPrefill(null);
          setApptModalOpen(true);
        }}
        onScheduleFollowUp={(source) => {
          setSelectedPatientHn(null);
          openFollowUpFromRecord(source);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'ยืนยัน'}
        tone={pendingConfirm?.tone ?? 'danger'}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          setConfirmBusy(true);
          try {
            await pendingConfirm.onConfirm();
            setPendingConfirm(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />

      {/* Clinic Settings Modal */}
      {settingsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 motion-backdrop-enter"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingSettings) {
              setSettingsModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clinic-settings-title"
            className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl w-full max-w-lg overflow-hidden shadow-xl motion-modal-enter max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
              <h2
                id="clinic-settings-title"
                className="font-display text-base font-bold text-[var(--ink-primary)]"
              >
                ตั้งค่าข้อมูลคลินิกและชุดสีระบบ
              </h2>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                aria-label="ปิดหน้าต่าง"
                className="p-1.5 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveClinicSettingsModal} className="p-6 space-y-5 overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  ชื่อคลินิก / หน่วยงาน (แสดงบนหัวรายงาน)
                </label>
                <input
                  type="text"
                  value={clinicNameInput}
                  onChange={(e) => setClinicNameInput(e.target.value)}
                  maxLength={120}
                  required
                  className="w-full px-3 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  ชื่อแพทย์แผนไทย / ผู้นวดเริ่มต้นในฟอร์ม
                </label>
                <input
                  type="text"
                  value={practitionerInput}
                  onChange={(e) => setPractitionerInput(e.target.value)}
                  maxLength={100}
                  required
                  className="w-full px-3 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  รายชื่อผู้นวด / แพทย์แผนไทยประจำคลินิก (รองรับนัดเวลาเดียวกันหลายคน)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {practitionersListInput.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--surface-card)] text-[var(--ink-primary)] border border-[var(--border-hairline)]"
                    >
                      <span>{name}</span>
                      {practitionersListInput.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPractitionersListInput((prev) => prev.filter((item) => item !== name))
                          }
                          aria-label={`ลบรายชื่อ ${name}`}
                          className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSettingsPractitionerInput}
                    onChange={(e) => setNewSettingsPractitionerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const trimmed = newSettingsPractitionerInput.trim();
                        if (
                          trimmed &&
                          !practitionersListInput.some(
                            (p) => p.trim().toLowerCase() === trimmed.toLowerCase(),
                          )
                        ) {
                          setPractitionersListInput((prev) => [...prev, trimmed]);
                          setNewSettingsPractitionerInput('');
                        }
                      }
                    }}
                    maxLength={100}
                    placeholder="เพิ่มชื่อผู้นวดอีกคน เช่น พท. สมหญิง ใจดี"
                    className="flex-1 px-3 py-1.5 text-xs bg-[var(--surface-card)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    disabled={!newSettingsPractitionerInput.trim()}
                    onClick={() => {
                      const trimmed = newSettingsPractitionerInput.trim();
                      if (
                        trimmed &&
                        !practitionersListInput.some(
                          (p) => p.trim().toLowerCase() === trimmed.toLowerCase(),
                        )
                      ) {
                        setPractitionersListInput((prev) => [...prev, trimmed]);
                        setNewSettingsPractitionerInput('');
                      }
                    }}
                    className="tactile-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    เพิ่มรายชื่อ
                  </button>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-[var(--ink-muted)] mb-2">
                  ชุดสีและโหมดแสงของระบบ (บันทึกอัตโนมัติในเบราว์เซอร์)
                </p>
                <ThemeSwitcher variant="grid" />
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  สำรอง / กู้คืนข้อมูลคลินิกบนเครื่อง (JSON)
                </p>
                <p className="text-[11px] text-[var(--ink-subtle)] leading-relaxed">
                  ข้อมูลทั้งหมดถูกบันทึกอัตโนมัติในเบราว์เซอร์เครื่องนี้โดยไม่ต้องล็อกอิน สามารถดาวน์โหลดไฟล์สำรองเพื่อเก็บไว้หรือย้ายไปเปิดเครื่องอื่นได้
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsModalOpen(false);
                      setSheetsModalOpen(true);
                    }}
                    className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#14532D] dark:text-[#ECFDF5] bg-[var(--bento-mint)]/85 hover:bg-[var(--bento-mint)] rounded-full cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    สำรองลง Google Sheets
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-full cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                    ดาวน์โหลดไฟล์ JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:border-[var(--accent)] rounded-full cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                    นำเข้าไฟล์ JSON
                  </button>
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleRestoreBackupFile}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-900/60 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  จัดการข้อมูลเก่า / ล้างข้อมูลตามปีงบประมาณ
                </p>
                <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                  กำหนดปีงบประมาณ พ.ศ. ที่ต้องการลบ หรือเลือกแบบเก่ากว่า 3 ปีย้อนหลัง (รอบปีงบประมาณ: {getThaiFiscalYearRange(parsedRetentionFyBE - 543).rangeLabelThai})
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <div className="inline-flex items-center rounded-full bg-[var(--surface-card)] border border-rose-200 dark:border-rose-800 px-3 py-1 gap-1.5">
                    <label
                      htmlFor="settings-fiscal-year-be"
                      className="text-[11px] font-semibold text-[var(--ink-muted)] whitespace-nowrap"
                    >
                      ปีงบประมาณ พ.ศ.
                    </label>
                    <input
                      id="settings-fiscal-year-be"
                      type="number"
                      inputMode="numeric"
                      min={2500}
                      max={2700}
                      step={1}
                      value={retentionTargetFyBEInput}
                      onChange={(e) => setRetentionTargetFyBEInput(e.target.value)}
                      className="w-16 text-xs font-extrabold text-[var(--ink-primary)] bg-transparent focus:outline-none text-center tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRetentionTargetFyBEInput(String(parsedRetentionFyBE));
                      setSettingsModalOpen(false);
                      setRetentionModalOpen(true);
                    }}
                    className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-200 bg-[var(--surface-card)] border border-rose-200 dark:border-rose-800 hover:border-rose-400 rounded-full cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    ลบข้อมูลปีงบประมาณ พ.ศ. {parsedRetentionFyBE} / 3 ปีย้อนหลัง
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-[var(--ink-muted)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-full hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="tactile-press px-5 py-2 text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full disabled:opacity-60 cursor-pointer"
                >
                  {savingSettings ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GoogleSheetsBackupModal
        open={sheetsModalOpen}
        clinicState={clinicStore}
        sync={sheetsSync}
        onClose={() => setSheetsModalOpen(false)}
      />

      <DataRetentionModal
        open={retentionModalOpen}
        clinicState={clinicStore}
        realtimeSyncEnabled={sheetsSync.realtimeEnabled}
        initialMode="specific_fiscal_year"
        initialFiscalYearBE={parsedRetentionFyBE}
        onDownloadBackup={handleDownloadBackup}
        onExecutePurge={handleExecutePurge}
        onClose={() => setRetentionModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <ClinicWorkspace />
      </ErrorBoundary>
    </ThemeProvider>
  );
}
