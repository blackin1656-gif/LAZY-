import { useEffect, useRef } from 'react';
import { CalendarPlus, Phone, X } from 'lucide-react';
import type { AppointmentRecord, VisitRecord } from '../types/clinic';
import {
  APPOINTMENT_STATUS_LABELS,
  SOURCE_LABELS,
  VISIT_STATUS_LABELS,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import { formatCurrencyTHB, formatThaiDate } from '../lib/dateUtils';

interface PatientTimelineDrawerProps {
  selectedHn: string | null;
  visits: VisitRecord[];
  appointments: AppointmentRecord[];
  onClose: () => void;
  onEditVisit: (visit: VisitRecord) => void;
  onEditAppointment: (appt: AppointmentRecord) => void;
  onScheduleFollowUp: (source: VisitRecord | AppointmentRecord) => void;
}

export function PatientTimelineDrawer({
  selectedHn,
  visits,
  appointments,
  onClose,
  onEditVisit,
  onEditAppointment,
  onScheduleFollowUp,
}: PatientTimelineDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!selectedHn) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [selectedHn, onClose]);

  if (!selectedHn) return null;

  const normalizedHn = selectedHn.trim().toLowerCase();
  const patientVisits = visits
    .filter((v) => v.hn.trim().toLowerCase() === normalizedHn)
    .sort((a, b) => `${b.visitDate} ${b.visitTime}`.localeCompare(`${a.visitDate} ${a.visitTime}`));

  const patientAppts = appointments
    .filter((a) => a.hn.trim().toLowerCase() === normalizedHn)
    .sort((a, b) =>
      `${b.appointmentDate} ${b.appointmentTime}`.localeCompare(
        `${a.appointmentDate} ${a.appointmentTime}`,
      ),
    );

  const latestInfo = patientVisits[0] ?? patientAppts[0];
  const totalFee = patientVisits
    .filter((v) => v.status !== 'cancelled')
    .reduce((sum, v) => sum + v.feeAmount, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex justify-end motion-backdrop-enter"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="patient-drawer-title"
        className="bg-[var(--surface-card)] w-full max-w-xl h-full border-l border-[var(--border-hairline)] flex flex-col overflow-hidden shadow-xl motion-drawer-right"
      >
        <div className="px-6 py-5 border-b border-[var(--border-hairline)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-subtle)] font-mono">
              <span>{latestInfo?.hn ?? selectedHn}</span>
              {latestInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{getCoverageLabel(latestInfo.coverageType, true)}</span>
                </>
              )}
            </div>
            <h2
              id="patient-drawer-title"
              className="font-display text-lg font-bold tracking-[-0.015em] text-[var(--ink-primary)] mt-1 truncate"
            >
              {latestInfo?.patientName ?? 'ประวัติผู้ป่วย'}
            </h2>
            {latestInfo?.phone && (
              <a
                href={`tel:${latestInfo.phone}`}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--accent-text)] hover:text-[var(--accent)] hover:underline font-mono mt-1"
              >
                <Phone className="w-3.5 h-3.5" />
                {latestInfo.phone}
              </a>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {latestInfo && (
              <button
                type="button"
                onClick={() => onScheduleFollowUp(latestInfo)}
                className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full transition-colors whitespace-nowrap cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                นัดครั้งถัดไป
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างประวัติผู้ป่วย"
              className="p-2 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary metrics strip */}
        <div className="grid grid-cols-3 divide-x divide-[var(--border-hairline)] border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
          <div className="px-5 py-3.5">
            <p className="text-xs text-[var(--ink-subtle)]">เข้ารับบริการ</p>
            <p className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
              {patientVisits.length} <span className="text-xs font-normal text-[var(--ink-subtle)]">ครั้ง</span>
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-xs text-[var(--ink-subtle)]">ประวัติการนัด</p>
            <p className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
              {patientAppts.length} <span className="text-xs font-normal text-[var(--ink-subtle)]">รายการ</span>
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-xs text-[var(--ink-subtle)]">มูลค่ารักษาสะสม</p>
            <p className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
              {formatCurrencyTHB(totalFee)} <span className="text-xs font-normal text-[var(--ink-subtle)]">บ.</span>
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {/* Visits History */}
          <section>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] mb-3">
              ประวัติการมารับบริการ ({patientVisits.length})
            </h3>
            {patientVisits.length === 0 ? (
              <p className="text-xs text-[var(--ink-subtle)] py-4 border-t border-[var(--border-subtle)]">
                ยังไม่มีประวัติการเข้ารับบริการ
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-hairline)]">
                {patientVisits.map((v) => (
                  <div key={v.id} className="py-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-[var(--ink-subtle)] tabular-nums">
                        <span className="font-medium text-[var(--ink-primary)]">{formatThaiDate(v.visitDate)}</span>
                        <span className="font-mono">{v.visitTime} น.</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${VISIT_STATUS_LABELS[v.status].textClass}`}>
                          {VISIT_STATUS_LABELS[v.status].label}
                        </span>
                      </div>
                      {v.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onEditVisit(v)}
                          className="text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          แก้ไข
                        </button>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[var(--ink-primary)] mt-1.5">
                      {v.procedures.map((p) => getProcedureLabel(p)).join(' · ')}
                    </p>
                    {v.diagnosis && (
                      <p className="text-xs text-[var(--ink-muted)] mt-1">อาการ/วินิจฉัย: {v.diagnosis}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-subtle)] mt-1.5">
                      <span>{getCoverageLabel(v.coverageType, true)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{v.practitioner}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatCurrencyTHB(v.feeAmount)} บ.</span>
                      <span aria-hidden="true">·</span>
                      <span>{SOURCE_LABELS[v.source]}</span>
                    </div>
                    {v.notes && (
                      <p className="text-xs text-[var(--ink-subtle)] mt-1.5">หมายเหตุ: {v.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Appointments History */}
          <section>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] mb-3">
              ประวัตินัดหมายทั้งหมด ({patientAppts.length})
            </h3>
            {patientAppts.length === 0 ? (
              <p className="text-xs text-[var(--ink-subtle)] py-4 border-t border-[var(--border-subtle)]">
                ยังไม่มีประวัติการนัดหมาย
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-hairline)]">
                {patientAppts.map((a) => (
                  <div key={a.id} className="py-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-[var(--ink-subtle)] tabular-nums">
                        <span className="font-medium text-[var(--ink-primary)]">
                          {formatThaiDate(a.appointmentDate)}
                        </span>
                        <span className="font-mono">{a.appointmentTime} น.</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${APPOINTMENT_STATUS_LABELS[a.status].textClass}`}>
                          {APPOINTMENT_STATUS_LABELS[a.status].label}
                        </span>
                      </div>
                      {a.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onEditAppointment(a)}
                          className="text-xs font-medium text-[var(--accent-text)] hover:text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          แก้ไขนัด
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-[var(--ink-primary)] mt-1">
                      {a.procedures.map((p) => getProcedureLabel(p)).join(' · ')}
                    </p>
                    {a.notes && <p className="text-xs text-[var(--ink-subtle)] mt-1">หมายเหตุ: {a.notes}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
