import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Ban, Copy, Plus, Search, UserCheck, X } from 'lucide-react';
import type {
  AppointmentRecord,
  AppointmentStatus,
  ClosedAppointmentDate,
  CoverageType,
  ProcedureCode,
} from '../types/clinic';
import {
  APPOINTMENT_STATUS_LABELS,
  COVERAGE_OPTIONS,
  PROCEDURE_OPTIONS,
  getCoverageLabel,
  getProcedureLabel,
  isStandardProcedure,
} from '../types/clinic';
import { formatThaiDate, getTodayISO, shiftDateISO } from '../lib/dateUtils';
import type { AppointmentInput } from '../lib/validation';

export interface AppointmentPrefill {
  hn: string;
  patientName: string;
  phone: string;
  coverageType: CoverageType;
  procedures: ProcedureCode[];
  practitioner: string;
  appointmentDate?: string;
  appointmentTime?: string;
  notes?: string;
  sourceDate?: string;
}

interface AppointmentModalProps {
  open: boolean;
  editingAppointment: AppointmentRecord | null;
  prefillAppointment: AppointmentPrefill | null;
  existingPatients: AppointmentPrefill[];
  closedDatesMap: Map<string, ClosedAppointmentDate>;
  defaultDate: string;
  defaultPractitioner: string;
  onClose: () => void;
  onSave: (input: AppointmentInput, appointmentId?: string) => Promise<void>;
}

const CLINIC_TIME_ROUNDS = ['09.30', '10.30', '13.30', '14.30', '15.30'] as const;

export function AppointmentModal({
  open,
  editingAppointment,
  prefillAppointment,
  existingPatients,
  closedDatesMap,
  defaultDate,
  defaultPractitioner,
  onClose,
  onSave,
}: AppointmentModalProps) {
  const [hn, setHn] = useState('');
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(defaultDate || getTodayISO());
  const [appointmentTime, setAppointmentTime] = useState('09.30');
  const [coverageType, setCoverageType] = useState<CoverageType>('UC');
  const [procedures, setProcedures] = useState<ProcedureCode[]>(['MASSAGE']);
  const [practitioner, setPractitioner] = useState(defaultPractitioner);
  const [status, setStatus] = useState<AppointmentStatus>('scheduled');
  const [notes, setNotes] = useState('');
  const [customProcedureInput, setCustomProcedureInput] = useState('');
  const [patientLookupQuery, setPatientLookupQuery] = useState('');
  const [copiedBannerName, setCopiedBannerName] = useState<string | null>(null);

  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const firstInputRef = useRef<HTMLInputElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setErrorMsg(null);
    setIsDirty(false);
    setShowUnsavedPrompt(false);
    setCustomProcedureInput('');
    setPatientLookupQuery('');

    if (editingAppointment) {
      setHn(editingAppointment.hn);
      setPatientName(editingAppointment.patientName);
      setPhone(editingAppointment.phone);
      setAppointmentDate(editingAppointment.appointmentDate);
      setAppointmentTime(editingAppointment.appointmentTime);
      setCoverageType(editingAppointment.coverageType);
      setProcedures(editingAppointment.procedures);
      setPractitioner(editingAppointment.practitioner);
      setStatus(editingAppointment.status);
      setNotes(editingAppointment.notes);
      setCopiedBannerName(null);
    } else if (prefillAppointment) {
      setHn(prefillAppointment.hn);
      setPatientName(prefillAppointment.patientName);
      setPhone(prefillAppointment.phone);
      setAppointmentDate(
        prefillAppointment.appointmentDate ||
          shiftDateISO(prefillAppointment.sourceDate || defaultDate || getTodayISO(), 7),
      );
      setAppointmentTime(prefillAppointment.appointmentTime || '09:00');
      setCoverageType(prefillAppointment.coverageType);
      setProcedures(
        prefillAppointment.procedures.length > 0 ? [...prefillAppointment.procedures] : [],
      );
      setPractitioner(prefillAppointment.practitioner || defaultPractitioner);
      setStatus('scheduled');
      setNotes(prefillAppointment.notes ?? '');
      setCopiedBannerName(prefillAppointment.patientName || prefillAppointment.hn || 'ผู้ป่วยเดิม');
    } else {
      setHn('');
      setPatientName('');
      setPhone('');
      setAppointmentDate(defaultDate || getTodayISO());
      setAppointmentTime('09.30');
      setCoverageType('UC');
      setProcedures(['MASSAGE']);
      setPractitioner(defaultPractitioner);
      setStatus('scheduled');
      setNotes('');
      setCopiedBannerName(null);
    }

    const timer = window.setTimeout(() => {
      // When copying an existing patient for follow-up, focus the date field directly so staff can adjust the next visit date immediately
      if (prefillAppointment && !editingAppointment) {
        dateInputRef.current?.focus();
      } else {
        firstInputRef.current?.focus();
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open, editingAppointment, prefillAppointment, defaultDate, defaultPractitioner]);

  const requestClose = useCallback(() => {
    if (submitting) return;
    if (isDirty) {
      setShowUnsavedPrompt(true);
    } else {
      onClose();
    }
  }, [submitting, isDirty, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, requestClose]);

  const matchedPatients = useMemo(() => {
    if (editingAppointment || existingPatients.length === 0) return [];
    const q = patientLookupQuery.trim().toLowerCase();
    if (!q) return existingPatients.slice(0, 5);
    return existingPatients
      .filter((p) => `${p.hn} ${p.patientName} ${p.phone}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [editingAppointment, existingPatients, patientLookupQuery]);

  if (!open) return null;

  const markDirty = () => {
    setIsDirty(true);
    setShowUnsavedPrompt(false);
    if (errorMsg) setErrorMsg(null);
  };

  const customProcedures = procedures.filter((code) => !isStandardProcedure(code));

  const applyPatientCopy = (patient: AppointmentPrefill) => {
    setHn(patient.hn);
    setPatientName(patient.patientName);
    setPhone(patient.phone);
    setCoverageType(patient.coverageType);
    if (patient.procedures.length > 0) {
      setProcedures([...patient.procedures]);
    }
    if (patient.practitioner) {
      setPractitioner(patient.practitioner);
    }
    if (patient.appointmentTime) {
      setAppointmentTime(patient.appointmentTime);
    }
    setCopiedBannerName(patient.patientName || patient.hn || 'ผู้ป่วยเดิม');
    setPatientLookupQuery('');
    markDirty();
  };

  const applyQuickOffsetDate = (deltaDays: number) => {
    const baseDate = prefillAppointment?.sourceDate || getTodayISO();
    setAppointmentDate(shiftDateISO(baseDate, deltaDays));
    markDirty();
  };

  const toggleProcedure = (code: ProcedureCode) => {
    markDirty();
    setProcedures((prev) =>
      prev.includes(code)
        ? prev.filter((item) => item !== code)
        : prev.length < 10
          ? [...prev, code]
          : prev,
    );
  };

  const handleAddCustomProcedure = () => {
    const trimmed = customProcedureInput.trim().slice(0, 80);
    if (!trimmed) return;
    markDirty();
    setProcedures((prev) => {
      if (prev.includes(trimmed) || prev.length >= 10) return prev;
      return [...prev, trimmed];
    });
    setCustomProcedureInput('');
  };

  const handleRemoveCustomProcedure = (code: string) => {
    markDirty();
    setProcedures((prev) => prev.filter((item) => item !== code));
  };

  const trimmedDate = appointmentDate.trim();
  const closedDateInfo = trimmedDate ? closedDatesMap.get(trimmedDate) : undefined;
  const isKeepingSameExistingDate = Boolean(
    editingAppointment && editingAppointment.appointmentDate === trimmedDate,
  );
  const isBlockedClosedDate = Boolean(closedDateInfo) && !isKeepingSameExistingDate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowUnsavedPrompt(false);

    if (isBlockedClosedDate && closedDateInfo) {
      setErrorMsg(
        `ไม่สามารถบันทึกนัดหมายได้ เนื่องจากวันที่ ${formatThaiDate(closedDateInfo.date)} ปิดรับนัดหมาย${closedDateInfo.reason ? ` (${closedDateInfo.reason})` : ''} กรุณาเลือกวันอื่นหรือเปิดรับนัดวันดังกล่าวก่อน`,
      );
      dateInputRef.current?.focus();
      return;
    }

    const pendingCustom = customProcedureInput.trim().slice(0, 80);
    const finalProcedures =
      pendingCustom && !procedures.includes(pendingCustom) && procedures.length < 10
        ? [...procedures, pendingCustom]
        : procedures;

    setSubmitting(true);
    try {
      await onSave(
        {
          hn: hn.trim(),
          patientName: patientName.trim(),
          phone: phone.trim(),
          appointmentDate: appointmentDate.trim(),
          appointmentTime: appointmentTime.trim(),
          coverageType,
          procedures: finalProcedures,
          practitioner: practitioner.trim(),
          status,
          notes: notes.trim(),
          linkedVisitId: editingAppointment?.linkedVisitId ?? '',
        },
        editingAppointment?.id,
      );
      setIsDirty(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} — ข้อมูลที่กรอกยังคงอยู่ครบ กรุณาตรวจสอบแล้วกดบันทึกอีกครั้ง`
          : 'ไม่สามารถบันทึกนัดหมายได้ในขณะนี้ ข้อมูลที่กรอกยังคงอยู่ครบ กรุณาลองกดบันทึกอีกครั้ง',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto motion-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="appt-modal-title"
        className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl w-full max-w-2xl my-8 overflow-hidden shadow-xl motion-modal-enter"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <div>
            <h2
              id="appt-modal-title"
              className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--ink-primary)]"
            >
              {editingAppointment
                ? 'แก้ไขตารางนัดหมายผู้ป่วย'
                : prefillAppointment
                  ? 'นัดหมายครั้งถัดไป (คัดลอกข้อมูลผู้ป่วยแล้ว)'
                  : 'สร้างนัดหมายผู้ป่วยใหม่'}
            </h2>
            <p className="text-xs text-[var(--ink-subtle)] mt-0.5">
              {prefillAppointment
                ? 'คัดลอกชื่อ เลข HN เบอร์โทร สิทธิ และหัตถการเดิมให้แล้ว เลือกวัน-เวลานัดใหม่แล้วบันทึกได้เลย'
                : 'ระบุวันเวลา เบอร์โทรศัพท์ และหัตถการที่นัดหมาย หรือเลือกคัดลอกข้อมูลจากผู้ป่วยเดิม'}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {showUnsavedPrompt && (
          <div
            role="alert"
            className="px-6 py-3 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/70 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-100"
          >
            <span>คุณมีการแก้ไขข้อมูลนัดหมายที่ยังไม่ได้บันทึก ต้องการปิดโดยไม่บันทึกใช่หรือไม่?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowUnsavedPrompt(false)}
                className="px-3 py-1 font-medium text-[var(--ink-primary)] bg-[var(--surface-card)] border border-amber-300 dark:border-amber-800 rounded-full hover:bg-amber-100/60 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
              >
                กลับไปแก้ไขต่อ
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1 font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-full transition-colors cursor-pointer"
              >
                ปิดโดยไม่บันทึก
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {copiedBannerName && !editingAppointment && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] flex items-center justify-between gap-2 text-xs text-[var(--accent-text)]">
              <div className="flex items-center gap-2 min-w-0">
                <UserCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="truncate">
                  คัดลอกรายละเอียดของ <strong>{copiedBannerName}</strong> เรียบร้อยแล้ว — ปรับวันเวลานัดใหม่ด้านล่างได้เลย
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCopiedBannerName(null)}
                aria-label="ปิดแถบแจ้งเตือน"
                className="text-[var(--accent-text)] hover:text-[var(--ink-primary)] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Quick copy from existing patients when creating a new appointment */}
          {!editingAppointment && existingPatients.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="appt-patient-lookup"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]"
                >
                  <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />
                  คัดลอกข้อมูลจากผู้ป่วยเดิม (ไม่ต้องพิมพ์ใหม่)
                </label>
                <span className="text-[11px] text-[var(--ink-subtle)]">คลิกชื่อเพื่อกรอกข้อมูลอัตโนมัติ</span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="appt-patient-lookup"
                  type="text"
                  value={patientLookupQuery}
                  onChange={(e) => setPatientLookupQuery(e.target.value)}
                  placeholder="ค้นหาชื่อ-นามสกุล, เลข HN หรือเบอร์โทรผู้ป่วยเดิม..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>
              {matchedPatients.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {matchedPatients.map((p, idx) => (
                    <button
                      key={`${p.hn}-${p.patientName}-${idx}`}
                      type="button"
                      onClick={() => applyPatientCopy(p)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[var(--ink-primary)] bg-[var(--surface-card)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent-text)] hover:border-[var(--accent-soft-border)] border border-[var(--border-hairline)] rounded-full transition-colors cursor-pointer"
                    >
                      <span className="font-medium">{p.patientName || 'ไม่ระบุชื่อ'}</span>
                      {p.hn && <span className="font-mono text-[11px] text-[var(--ink-subtle)]">{p.hn}</span>}
                      <span className="text-[11px] text-[var(--ink-subtle)]">
                        · {getCoverageLabel(p.coverageType, true)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[var(--ink-subtle)]">ไม่พบผู้ป่วยเดิมที่ตรงกับคำค้น</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="appt-hn" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                เลข HN
              </label>
              <input
                ref={firstInputRef}
                id="appt-hn"
                type="text"
                value={hn}
                onChange={(e) => {
                  setHn(e.target.value);
                  markDirty();
                }}
                maxLength={32}
                placeholder="HN-690125"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="appt-name" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                ชื่อ-นามสกุลผู้ป่วย
              </label>
              <input
                id="appt-name"
                type="text"
                value={patientName}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  markDirty();
                }}
                maxLength={120}
                placeholder="เช่น นายวิชัย บุญมี"
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="appt-phone" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  เบอร์โทรศัพท์ติดต่อ
                </label>
                <input
                  id="appt-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    markDirty();
                  }}
                  maxLength={25}
                  placeholder="089-123-4567"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>
              <div>
                <label htmlFor="appt-date" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  วันที่นัดหมาย
                </label>
                <input
                  ref={dateInputRef}
                  id="appt-date"
                  type="date"
                  aria-invalid={isBlockedClosedDate || undefined}
                  value={appointmentDate}
                  onChange={(e) => {
                    setAppointmentDate(e.target.value);
                    markDirty();
                  }}
                  className={`w-full px-3.5 py-2 text-sm font-mono border rounded-xl focus:outline-none focus:ring-2 ${
                    isBlockedClosedDate
                      ? 'border-rose-400 dark:border-rose-500/70 bg-rose-50/50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 focus:border-rose-600 focus:ring-rose-600/20'
                      : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:ring-[var(--accent)]/20'
                  }`}
                />
              </div>
              <div>
                <label htmlFor="appt-time" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  เวลานัดหมาย
                </label>
                <input
                  ref={timeInputRef}
                  id="appt-time"
                  type="text"
                  list="appt-time-suggestions"
                  value={appointmentTime}
                  onChange={(e) => {
                    setAppointmentTime(e.target.value);
                    markDirty();
                  }}
                  maxLength={30}
                  placeholder="เช่น 09.30 หรือพิมพ์กำหนดเอง"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
                <datalist id="appt-time-suggestions">
                  {CLINIC_TIME_ROUNDS.map((slot) => (
                    <option key={slot} value={slot} />
                  ))}
                </datalist>
              </div>
            </div>

            {closedDateInfo && (
              <div
                role="status"
                className={`px-3.5 py-2.5 rounded-xl border flex items-start gap-2 text-xs ${
                  isBlockedClosedDate
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900/70 text-rose-800 dark:text-rose-200'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
                }`}
              >
                <Ban
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    isBlockedClosedDate ? 'text-rose-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'
                  }`}
                />
                <span>
                  {isBlockedClosedDate ? (
                    <>
                      <strong>วันที่ {formatThaiDate(closedDateInfo.date)} ปิดรับนัดหมาย</strong>
                      {closedDateInfo.reason ? ` (${closedDateInfo.reason})` : ''} —
                      กรุณาเลือกวันอื่นที่เปิดรับนัดก่อนบันทึก
                    </>
                  ) : (
                    <>
                      หมายเหตุ: วันที่ {formatThaiDate(closedDateInfo.date)} ถูกตั้งปิดรับนัดหมายไว้
                      {closedDateInfo.reason ? ` (${closedDateInfo.reason})` : ''} —
                      สามารถอัปเดตสถานะหรือเลื่อนวันนัดผู้ป่วยรายนี้ได้ทันที
                    </>
                  )}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--ink-subtle)] mr-1">เลือกรอบเวลา:</span>
              {CLINIC_TIME_ROUNDS.map((slot) => {
                const active = appointmentTime.trim().replace(':', '.') === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      setAppointmentTime(slot);
                      markDirty();
                    }}
                    className={`tactile-press px-2.5 py-1 text-xs font-mono tabular-nums rounded-full border cursor-pointer ${
                      active
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)] font-semibold'
                        : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent-text)] hover:border-[var(--accent-soft-border)]'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  const isStandard = CLINIC_TIME_ROUNDS.some(
                    (slot) => appointmentTime.trim().replace(':', '.') === slot,
                  );
                  if (isStandard) {
                    setAppointmentTime('');
                    markDirty();
                  }
                  timeInputRef.current?.focus();
                }}
                className={`tactile-press px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer ${
                  appointmentTime.trim() !== '' &&
                  !CLINIC_TIME_ROUNDS.some(
                    (slot) => appointmentTime.trim().replace(':', '.') === slot,
                  )
                    ? 'bg-[var(--accent-tint)] text-[var(--accent-text)] border-[var(--accent)] font-semibold'
                    : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--surface-card)]'
                }`}
              >
                กำหนดเอง
              </button>
            </div>

            {!editingAppointment && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[var(--ink-subtle)] mr-1">เลื่อนวันนัดด่วน:</span>
                {(
                  [
                    { label: '+3 วัน', days: 3 },
                    { label: '+7 วัน (สัปดาห์หน้า)', days: 7 },
                    { label: '+14 วัน', days: 14 },
                    { label: '+30 วัน', days: 30 },
                  ] as const
                ).map((preset) => {
                  const targetDate = shiftDateISO(
                    prefillAppointment?.sourceDate || getTodayISO(),
                    preset.days,
                  );
                  const isTargetClosed = closedDatesMap.has(targetDate);
                  return (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => applyQuickOffsetDate(preset.days)}
                      className={`tactile-press px-2.5 py-0.5 text-[11px] font-medium rounded-full border cursor-pointer ${
                        isTargetClosed
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950/80 border-rose-200 dark:border-rose-900/70'
                          : 'text-[var(--accent-text)] bg-[var(--accent-tint)] hover:opacity-85 border-[var(--accent-soft-border)]'
                      }`}
                    >
                      {preset.label}
                      {isTargetClosed ? ' (ปิดนัด)' : ''}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="appt-coverage" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                ประเภทสิทธิการรักษา
              </label>
              <select
                id="appt-coverage"
                value={coverageType}
                onChange={(e) => {
                  setCoverageType(e.target.value as CoverageType);
                  markDirty();
                }}
                className="w-full px-3.5 py-2 text-sm text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              >
                {COVERAGE_OPTIONS.map((cov) => (
                  <option key={cov.code} value={cov.code}>
                    {cov.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="appt-status" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                สถานะนัดหมาย
              </label>
              <select
                id="appt-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as AppointmentStatus);
                  markDirty();
                }}
                className="w-full px-3.5 py-2 text-sm text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              >
                {(Object.keys(APPOINTMENT_STATUS_LABELS) as AppointmentStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {APPOINTMENT_STATUS_LABELS[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                หัตถการที่นัดหมาย
              </label>
              <span className="text-xs text-[var(--ink-subtle)] tabular-nums">
                เลือกแล้ว {procedures.length} รายการ
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PROCEDURE_OPTIONS.map((proc) => {
                const checked = procedures.includes(proc.code);
                return (
                  <label
                    key={proc.code}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--ink-primary)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProcedure(proc.code)}
                      className="accent-[var(--accent)]"
                    />
                    <span>{proc.label}</span>
                  </label>
                );
              })}
            </div>

            {/* Custom user-defined procedure section */}
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
              <label
                htmlFor="appt-custom-procedure"
                className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5"
              >
                กำหนดหัตถการเอง (พิมพ์เพิ่มได้)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="appt-custom-procedure"
                  type="text"
                  value={customProcedureInput}
                  onChange={(e) => {
                    setCustomProcedureInput(e.target.value);
                    markDirty();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomProcedure();
                    }
                  }}
                  maxLength={80}
                  placeholder="ระบุชื่อหัตถการเอง เช่น สุมยาสมุนไพร, บ่งต้อ, แช่เท้าสมุนไพร..."
                  className="flex-1 px-3.5 py-2 text-xs bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
                <button
                  type="button"
                  onClick={handleAddCustomProcedure}
                  disabled={!customProcedureInput.trim() || procedures.length >= 10}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] hover:opacity-85 disabled:opacity-50 rounded-full transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  เพิ่มหัตถการ
                </button>
              </div>
              {customProcedures.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {customProcedures.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full"
                    >
                      <span>{getProcedureLabel(code)}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomProcedure(code)}
                        aria-label={`ลบหัตถการ ${getProcedureLabel(code)}`}
                        className="text-[var(--accent-text)] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="appt-practitioner" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                แพทย์แผนไทยผู้รับผิดชอบ
              </label>
              <input
                id="appt-practitioner"
                type="text"
                value={practitioner}
                onChange={(e) => {
                  setPractitioner(e.target.value);
                  markDirty();
                }}
                maxLength={100}
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
            <div>
              <label htmlFor="appt-notes" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                บันทึกนัดหมาย / การเตรียมตัว
              </label>
              <input
                id="appt-notes"
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  markDirty();
                }}
                maxLength={1000}
                placeholder="เช่น งดรับประทานอาหารหนักก่อนนวด 1 ชม."
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={requestClose}
              className="px-4 py-2 text-sm font-medium text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-full hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="tactile-press px-5 py-2 text-sm font-semibold text-white bg-[var(--accent)] rounded-full hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'กำลังบันทึก...' : editingAppointment ? 'บันทึกการแก้ไขนัดหมาย' : 'บันทึกตารางนัดหมาย'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
