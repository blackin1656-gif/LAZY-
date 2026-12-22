import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Ban, CalendarCheck, X } from 'lucide-react';
import type { AppointmentRecord, ClosedAppointmentDate } from '../types/clinic';
import { formatThaiDate, formatThaiDateFull, getTodayISO, shiftDateISO } from '../lib/dateUtils';

interface CloseAppointmentDateModalProps {
  open: boolean;
  initialDate: string;
  closedDates: ClosedAppointmentDate[];
  appointments: AppointmentRecord[];
  onClose: () => void;
  onSaveClosedDates: (dates: string[], reason: string) => Promise<void>;
  onReopenDate: (record: ClosedAppointmentDate) => Promise<void>;
}

const REASON_PRESETS = [
  'วันหยุดราชการ',
  'แพทย์ลาประชุม / อบรม',
  'คลินิกปิดทำการ',
  'งดรับนัดชั่วคราว',
] as const;

function expandDateRange(startISO: string, endISO: string, maxDays = 62): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startISO)) return [];
  if (!endISO || !/^\d{4}-\d{2}-\d{2}$/.test(endISO) || endISO < startISO) {
    return [startISO];
  }
  const result: string[] = [];
  let current = startISO;
  while (current <= endISO && result.length < maxDays) {
    result.push(current);
    const next = shiftDateISO(current, 1);
    if (next <= current) break;
    current = next;
  }
  return result;
}

export function CloseAppointmentDateModal({
  open,
  initialDate,
  closedDates,
  appointments,
  onClose,
  onSaveClosedDates,
  onReopenDate,
}: CloseAppointmentDateModalProps) {
  const [startDate, setStartDate] = useState(initialDate || getTodayISO());
  const [useRange, setUseRange] = useState(false);
  const [endDate, setEndDate] = useState(initialDate || getTodayISO());
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dateInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const closedByDate = useMemo(() => {
    const map = new Map<string, ClosedAppointmentDate>();
    for (const c of closedDates) {
      map.set(c.date, c);
    }
    return map;
  }, [closedDates]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const base = initialDate || getTodayISO();
    const existing = closedByDate.get(base);
    setStartDate(base);
    setEndDate(base);
    setUseRange(false);
    setReason(existing?.reason ?? '');
    setErrorMsg(null);

    const timer = window.setTimeout(() => {
      dateInputRef.current?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open, initialDate, closedByDate]);

  const requestClose = useCallback(() => {
    if (submitting || reopeningId) return;
    onClose();
  }, [submitting, reopeningId, onClose]);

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

  const selectedDates = useMemo(() => {
    if (!startDate) return [];
    return useRange ? expandDateRange(startDate, endDate) : [startDate];
  }, [startDate, useRange, endDate]);

  const affectedActiveAppointmentsCount = useMemo(() => {
    if (selectedDates.length === 0) return 0;
    const dateSet = new Set(selectedDates);
    return appointments.filter(
      (a) =>
        dateSet.has(a.appointmentDate) &&
        (a.status === 'scheduled' || a.status === 'confirmed'),
    ).length;
  }, [appointments, selectedDates]);

  const today = getTodayISO();
  const visibleClosedDates = useMemo(() => {
    const upcoming = closedDates.filter((c) => c.date >= today);
    const pastRecent = closedDates.filter((c) => c.date < today).slice(-5).reverse();
    return [...upcoming, ...pastRecent];
  }, [closedDates, today]);

  if (!open) return null;

  const isEditingExistingSingle = !useRange && closedByDate.has(startDate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!startDate) {
      setErrorMsg('กรุณาเลือกวันที่ที่ต้องการปิดรับนัดหมาย');
      dateInputRef.current?.focus();
      return;
    }

    if (useRange && endDate && endDate < startDate) {
      setErrorMsg('วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น กรุณาตรวจสอบช่วงวันที่อีกครั้ง');
      return;
    }

    if (selectedDates.length === 0) {
      setErrorMsg('ไม่พบวันที่ที่ถูกต้อง กรุณาเลือกวันที่ใหม่อีกครั้ง');
      return;
    }

    setSubmitting(true);
    try {
      await onSaveClosedDates(selectedDates, reason.trim());
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกวันปิดรับนัดหมายได้ กรุณาลองใหม่อีกครั้ง',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopen = async (record: ClosedAppointmentDate) => {
    setReopeningId(record.id);
    setErrorMsg(null);
    try {
      await onReopenDate(record);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถเปิดรับนัดหมายวันดังกล่าวได้ กรุณาลองใหม่อีกครั้ง',
      );
    } finally {
      setReopeningId(null);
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
        aria-labelledby="close-date-modal-title"
        className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl w-full max-w-lg my-8 overflow-hidden shadow-xl motion-modal-enter"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border border-rose-200/80 dark:border-rose-900/70 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="close-date-modal-title"
                className="font-display text-base font-bold tracking-[-0.015em] text-[var(--ink-primary)]"
              >
                ปิดวันนัดหมาย / จัดการวันหยุดคลินิก
              </h2>
              <p className="text-xs text-[var(--ink-subtle)] mt-0.5">
                กำหนดวันที่งดรับนัดหมาย ระบบจะแสดงสถานะบนปฏิทินและป้องกันการลงนัดใหม่ในวันนั้น
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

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

          {/* Single Date or Date Range Switch */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="closed-start-date" className="text-xs font-medium text-[var(--ink-muted)]">
                {useRange ? 'ช่วงวันที่ปิดรับนัดหมาย' : 'วันที่ต้องการปิดรับนัดหมาย'}
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useRange}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseRange(checked);
                    if (checked && endDate < startDate) {
                      setEndDate(startDate);
                    }
                    setErrorMsg(null);
                  }}
                  className="accent-[var(--accent)]"
                />
                ปิดต่อเนื่องหลายวัน
              </label>
            </div>

            <div className={`grid gap-3 ${useRange ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              <div>
                {useRange && (
                  <span className="block text-[11px] text-[var(--ink-subtle)] mb-1">ตั้งแต่วันที่</span>
                )}
                <input
                  ref={dateInputRef}
                  id="closed-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartDate(val);
                    if (useRange && endDate < val) setEndDate(val);
                    const existing = closedByDate.get(val);
                    if (!useRange && existing) {
                      setReason(existing.reason);
                    }
                    setErrorMsg(null);
                  }}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                />
              </div>

              {useRange && (
                <div>
                  <span className="block text-[11px] text-[var(--ink-subtle)] mb-1">ถึงวันที่</span>
                  <input
                    id="closed-end-date"
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
                  />
                </div>
              )}
            </div>

            {selectedDates.length > 0 && (
              <p className="text-xs text-[var(--ink-subtle)]">
                {selectedDates.length === 1
                  ? `เลือกวันที่ ${formatThaiDateFull(selectedDates[0])}`
                  : `เลือกช่วงวันที่ ${formatThaiDate(selectedDates[0])} – ${formatThaiDate(selectedDates[selectedDates.length - 1])} (รวม ${selectedDates.length} วัน)`}
              </p>
            )}
          </div>

          {affectedActiveAppointmentsCount > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/70 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                พบผู้ป่วยที่นัดหมายไว้แล้ว <strong>{affectedActiveAppointmentsCount} นัด</strong> ในวันที่เลือก
                ระบบจะยังคงแสดงรายชื่อนัดเดิมไว้ในตาราง เพื่อให้เจ้าหน้าที่โทรแจ้งเลื่อนนัดได้สะดวก
              </span>
            </div>
          )}

          {/* Reason Input & Quick Presets */}
          <div className="space-y-2">
            <label htmlFor="closed-reason" className="block text-xs font-medium text-[var(--ink-muted)]">
              เหตุผล / หมายเหตุการปิดรับนัด (ไม่บังคับ)
            </label>
            <input
              id="closed-reason"
              type="text"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrorMsg(null);
              }}
              maxLength={120}
              placeholder="เช่น วันหยุดนักขัตฤกษ์, แพทย์ไปราชการ..."
              className="w-full px-3.5 py-2 text-sm bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {REASON_PRESETS.map((preset) => {
                const active = reason.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(active ? '' : preset)}
                    className={`tactile-press px-2.5 py-1 text-xs rounded-full border cursor-pointer ${
                      active
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-800 font-medium'
                        : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:bg-[var(--surface-card)]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={requestClose}
              className="tactile-press px-4 py-2 text-xs font-medium text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="tactile-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-full disabled:opacity-60 cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" />
              {submitting
                ? 'กำลังบันทึก...'
                : isEditingExistingSingle
                  ? 'อัปเดตเหตุผลวันปิดนัด'
                  : selectedDates.length > 1
                    ? `ยืนยันปิดรับนัด ${selectedDates.length} วัน`
                    : 'ยืนยันปิดวันนัดหมาย'}
            </button>
          </div>

          {/* Existing Closed Dates Management List */}
          <div className="pt-4 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                รายการวันที่ปิดรับนัดหมายไว้ ({closedDates.length} วัน)
              </h3>
              <span className="text-[11px] text-[var(--ink-subtle)]">กดเพื่อเปิดรับนัดอีกครั้ง</span>
            </div>

            {visibleClosedDates.length === 0 ? (
              <p className="text-xs text-[var(--ink-subtle)] py-3 text-center bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-hairline)]">
                ยังไม่มีวันที่ถูกปิดรับนัดหมาย
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {visibleClosedDates.map((item) => {
                  const isPast = item.date < today;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs ${
                        isPast
                          ? 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--ink-subtle)]'
                          : 'bg-rose-50/50 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-900/70 text-[var(--ink-primary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-medium font-mono tabular-nums text-[var(--ink-primary)]">
                          {formatThaiDate(item.date)}
                          {isPast && (
                            <span className="ml-1.5 font-sans text-[11px] font-normal text-[var(--ink-subtle)]">
                              (ผ่านมาแล้ว)
                            </span>
                          )}
                        </p>
                        {item.reason && (
                          <p className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">{item.reason}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={reopeningId === item.id}
                        onClick={() => handleReopen(item)}
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1 text-[11px] font-medium text-[var(--accent-text)] bg-[var(--surface-card)] hover:bg-[var(--accent-tint)] border border-[var(--border-hairline)] hover:border-[var(--accent-soft-border)] rounded-full whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        {reopeningId === item.id ? 'กำลังเปิด...' : 'เปิดรับนัด'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
