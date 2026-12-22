import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Plus, X } from 'lucide-react';
import type {
  CoverageType,
  ProcedureCode,
  VisitRecord,
  VisitStatus,
} from '../types/clinic';
import {
  COVERAGE_OPTIONS,
  PROCEDURE_OPTIONS,
  VISIT_STATUS_LABELS,
  getProcedureLabel,
  isStandardProcedure,
} from '../types/clinic';
import { getCurrentTimeHHmm, getTodayISO } from '../lib/dateUtils';
import { FIELD_LIMITS, type VisitInput } from '../lib/validation';

interface VisitModalProps {
  open: boolean;
  editingVisit: VisitRecord | null;
  defaultDate: string;
  defaultPractitioner: string;
  onClose: () => void;
  onSave: (input: VisitInput, visitId?: string) => Promise<void>;
}

const CLINIC_TIME_ROUNDS = ['09.30', '10.30', '13.30', '14.30', '15.30'] as const;

function parseForgivingFee(raw: string): number | null {
  const cleaned = raw.replace(/[฿,\sบาท]/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function VisitModal({
  open,
  editingVisit,
  defaultDate,
  defaultPractitioner,
  onClose,
  onSave,
}: VisitModalProps) {
  const [hn, setHn] = useState('');
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [visitDate, setVisitDate] = useState(defaultDate || getTodayISO());
  const [visitTime, setVisitTime] = useState(getCurrentTimeHHmm());
  const [coverageType, setCoverageType] = useState<CoverageType>('UC');
  const [procedures, setProcedures] = useState<ProcedureCode[]>(['MASSAGE']);
  const [diagnosis, setDiagnosis] = useState('');
  const [practitioner, setPractitioner] = useState(defaultPractitioner);
  const [feeInput, setFeeInput] = useState<string>('250');
  const [status, setStatus] = useState<VisitStatus>('completed');
  const [notes, setNotes] = useState('');
  const [customProcedureInput, setCustomProcedureInput] = useState('');

  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const firstInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setErrorMsg(null);
    setFeeError(null);
    setIsDirty(false);
    setShowUnsavedPrompt(false);
    setCustomProcedureInput('');

    if (editingVisit) {
      setHn(editingVisit.hn);
      setPatientName(editingVisit.patientName);
      setPhone(editingVisit.phone);
      setVisitDate(editingVisit.visitDate);
      setVisitTime(editingVisit.visitTime);
      setCoverageType(editingVisit.coverageType);
      setProcedures(editingVisit.procedures);
      setDiagnosis(editingVisit.diagnosis);
      setPractitioner(editingVisit.practitioner);
      setFeeInput(String(editingVisit.feeAmount));
      setStatus(editingVisit.status);
      setNotes(editingVisit.notes);
    } else {
      setHn('');
      setPatientName('');
      setPhone('');
      setVisitDate(defaultDate || getTodayISO());
      setVisitTime(getCurrentTimeHHmm());
      setCoverageType('UC');
      setProcedures(['MASSAGE']);
      setDiagnosis('');
      setPractitioner(defaultPractitioner);
      setFeeInput('250');
      setStatus('waiting');
      setNotes('');
    }

    const timer = window.setTimeout(() => {
      firstInputRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open, editingVisit, defaultDate, defaultPractitioner]);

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

  if (!open) return null;

  const markDirty = () => {
    setIsDirty(true);
    setShowUnsavedPrompt(false);
    if (errorMsg) setErrorMsg(null);
  };

  const validateFee = (raw: string): string | null => {
    const parsed = parseForgivingFee(raw);
    if (parsed === null) {
      return 'กรุณากรอกค่าบริการเป็นตัวเลข เช่น 250 หรือ 1,200.50 (หรือเว้นว่างหากไม่มีค่าบริการ)';
    }
    if (parsed < FIELD_LIMITS.feeMin || parsed > FIELD_LIMITS.feeMax) {
      return `ค่าบริการต้องอยู่ระหว่าง ${FIELD_LIMITS.feeMin} ถึง ${FIELD_LIMITS.feeMax.toLocaleString('th-TH')} บาท`;
    }
    return null;
  };

  const customProcedures = procedures.filter((code) => !isStandardProcedure(code));

  const toggleProcedure = (code: ProcedureCode) => {
    markDirty();
    setProcedures((prev) => {
      const next = prev.includes(code)
        ? prev.filter((item) => item !== code)
        : prev.length < 10
          ? [...prev, code]
          : prev;
      const suggestedFee = next.reduce((sum, procCode) => {
        const opt = PROCEDURE_OPTIONS.find((p) => p.code === procCode);
        return sum + (opt?.defaultFee ?? 0);
      }, 0);
      setFeeInput(String(suggestedFee));
      setFeeError(null);
      return next;
    });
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowUnsavedPrompt(false);

    const feeValidationError = validateFee(feeInput);
    if (feeValidationError) {
      setFeeError(feeValidationError);
      return;
    }

    const parsedFee = parseForgivingFee(feeInput) ?? 0;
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
          visitDate: visitDate.trim(),
          visitTime: visitTime.trim(),
          coverageType,
          procedures: finalProcedures,
          diagnosis: diagnosis.trim(),
          practitioner: practitioner.trim(),
          feeAmount: parsedFee,
          status,
          source: editingVisit?.source ?? 'manual',
          hisDepartment: editingVisit?.hisDepartment || 'คลินิกแพทย์แผนไทย',
          notes: notes.trim(),
        },
        editingVisit?.id,
      );
      setIsDirty(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} — ข้อมูลที่คุณกรอกยังคงอยู่ครบ กรุณาตรวจสอบแล้วกดบันทึกอีกครั้ง`
          : 'ไม่สามารถบันทึกข้อมูลได้ในขณะนี้ ข้อมูลที่คุณกรอกยังคงอยู่ครบ กรุณาลองกดบันทึกอีกครั้ง',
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
        aria-labelledby="visit-modal-title"
        className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl w-full max-w-2xl my-8 overflow-hidden shadow-xl motion-modal-enter"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <div>
            <h2
              id="visit-modal-title"
              className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--ink-primary)]"
            >
              {editingVisit ? 'แก้ไขข้อมูลผู้มารับบริการ' : 'ลงทะเบียนผู้มารับบริการแพทย์แผนไทย'}
            </h2>
            <p className="text-xs text-[var(--ink-subtle)] mt-0.5">
              บันทึกประวัติการรักษา ประเภทสิทธิ และหัตถการแพทย์แผนไทย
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
            <span>คุณมีการแก้ไขข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดหน้าต่างโดยไม่บันทึกใช่หรือไม่?</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="visit-hn" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                เลข HN
              </label>
              <input
                ref={firstInputRef}
                id="visit-hn"
                type="text"
                value={hn}
                onChange={(e) => {
                  setHn(e.target.value);
                  markDirty();
                }}
                maxLength={32}
                placeholder="เช่น HN-690125"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="visit-name" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                ชื่อ-นามสกุลผู้ป่วย
              </label>
              <input
                id="visit-name"
                type="text"
                value={patientName}
                onChange={(e) => {
                  setPatientName(e.target.value);
                  markDirty();
                }}
                maxLength={120}
                placeholder="เช่น นางสมหญิง รักสุขภาพ"
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="visit-phone" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  เบอร์โทรศัพท์
                </label>
                <input
                  id="visit-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    markDirty();
                  }}
                  maxLength={25}
                  placeholder="081-234-5678"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>
              <div>
                <label htmlFor="visit-date" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  วันที่รับบริการ
                </label>
                <input
                  id="visit-date"
                  type="date"
                  value={visitDate}
                  onChange={(e) => {
                    setVisitDate(e.target.value);
                    markDirty();
                  }}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>
              <div>
                <label htmlFor="visit-time" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                  เวลารับบริการ
                </label>
                <input
                  ref={timeInputRef}
                  id="visit-time"
                  type="text"
                  list="visit-time-suggestions"
                  value={visitTime}
                  onChange={(e) => {
                    setVisitTime(e.target.value);
                    markDirty();
                  }}
                  maxLength={30}
                  placeholder="เช่น 09.30 หรือพิมพ์กำหนดเอง"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
                <datalist id="visit-time-suggestions">
                  {CLINIC_TIME_ROUNDS.map((slot) => (
                    <option key={slot} value={slot} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--ink-subtle)] mr-1">เลือกรอบเวลา:</span>
              {CLINIC_TIME_ROUNDS.map((slot) => {
                const active = visitTime.trim().replace(':', '.') === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => {
                      setVisitTime(slot);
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
                    (slot) => visitTime.trim().replace(':', '.') === slot,
                  );
                  if (isStandard) {
                    setVisitTime('');
                    markDirty();
                  }
                  timeInputRef.current?.focus();
                }}
                className={`tactile-press px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer ${
                  visitTime.trim() !== '' &&
                  !CLINIC_TIME_ROUNDS.some((slot) => visitTime.trim().replace(':', '.') === slot)
                    ? 'bg-[var(--accent-tint)] text-[var(--accent-text)] border-[var(--accent)] font-semibold'
                    : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--surface-card)]'
                }`}
              >
                กำหนดเอง
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="visit-coverage" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                ประเภทสิทธิการรักษา
              </label>
              <select
                id="visit-coverage"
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
              <label htmlFor="visit-status" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                สถานะการรับบริการ
              </label>
              <select
                id="visit-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as VisitStatus);
                  markDirty();
                }}
                className="w-full px-3.5 py-2 text-sm text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              >
                {(Object.keys(VISIT_STATUS_LABELS) as VisitStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {VISIT_STATUS_LABELS[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-medium text-[var(--ink-muted)]">
                หัตถการแพทย์แผนไทยที่รับบริการ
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
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-sm cursor-pointer transition-colors ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--ink-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProcedure(proc.code)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[var(--ink-primary)] leading-snug">{proc.label}</p>
                      <p className="text-[11px] text-[var(--ink-subtle)] font-mono tabular-nums mt-0.5">
                        รหัส {proc.hisCode} · {proc.defaultFee} บ.
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Custom user-defined procedure section */}
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
              <label
                htmlFor="visit-custom-procedure"
                className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5"
              >
                กำหนดหัตถการเอง (พิมพ์เพิ่มได้)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="visit-custom-procedure"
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="visit-diagnosis" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                อาการสำคัญ / วินิจฉัย (ICD-10-TM)
              </label>
              <input
                id="visit-diagnosis"
                type="text"
                value={diagnosis}
                onChange={(e) => {
                  setDiagnosis(e.target.value);
                  markDirty();
                }}
                maxLength={200}
                placeholder="เช่น U77.1 ลมปลายปัตคาดสัญญาณหลัง, ปวดตึงบ่าไหล่"
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
            <div>
              <label htmlFor="visit-fee" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                ค่าบริการรวม (บาท)
              </label>
              <input
                id="visit-fee"
                type="text"
                inputMode="decimal"
                value={feeInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setFeeInput(next);
                  markDirty();
                  // Clear error immediately once the field becomes valid
                  if (feeError && validateFee(next) === null) {
                    setFeeError(null);
                  }
                }}
                onBlur={() => setFeeError(validateFee(feeInput))}
                aria-invalid={Boolean(feeError)}
                aria-describedby={feeError ? 'visit-fee-error' : undefined}
                placeholder="0"
                className={`w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border rounded-xl focus:outline-none focus:ring-2 ${
                  feeError
                    ? 'border-rose-400 dark:border-rose-500/70 focus:border-rose-600 focus:ring-rose-500/20'
                    : 'border-[var(--border-hairline)] focus:border-[var(--accent)] focus:ring-[var(--accent)]/20'
                }`}
              />
              {feeError && (
                <p id="visit-fee-error" role="alert" className="text-[11px] text-rose-700 dark:text-rose-400 mt-1">
                  {feeError}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="visit-practitioner" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                แพทย์แผนไทยผู้ให้บริการ
              </label>
              <input
                id="visit-practitioner"
                type="text"
                value={practitioner}
                onChange={(e) => {
                  setPractitioner(e.target.value);
                  markDirty();
                }}
                maxLength={100}
                placeholder="เช่น ขวัญจุฑา พุดซ้อน"
                className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
            </div>
            <div>
              <label htmlFor="visit-notes" className="block text-xs font-medium text-[var(--ink-muted)] mb-1.5">
                หมายเหตุ / ข้อควรระวังเพิ่มเติม
              </label>
              <input
                id="visit-notes"
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  markDirty();
                }}
                maxLength={1000}
                placeholder="ประวัติแพ้สมุนไพร โรคประจำตัว หรือคำแนะนำหลังรักษา"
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
              {submitting ? 'กำลังบันทึก...' : editingVisit ? 'บันทึกการแก้ไข' : 'บันทึกผู้รับบริการ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
