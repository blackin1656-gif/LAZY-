import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  List,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AppointmentRecord,
  AppointmentStatus,
  ClosedAppointmentDate,
} from '../types/clinic';
import {
  APPOINTMENT_STATUS_LABELS,
  PROCEDURE_OPTIONS,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import { CloseAppointmentDateModal } from './CloseAppointmentDateModal';
import {
  THAI_SHORT_WEEKDAYS,
  buildMonthCalendarCells,
  formatThaiDate,
  formatThaiDateFull,
  formatThaiMonthYear,
  getCurrentMonthKey,
  getTodayISO,
  shiftMonthKey,
} from '../lib/dateUtils';

interface AppointmentsViewProps {
  appointments: AppointmentRecord[];
  closedDates: ClosedAppointmentDate[];
  loading: boolean;
  lastSavedAppointmentSignal?: { date: string; seq: number } | null;
  onOpenNewAppointment: (defaultDate?: string) => void;
  onEditAppointment: (appt: AppointmentRecord) => void;
  onDuplicateNextAppointment: (appt: AppointmentRecord) => void;
  onDeleteAppointment: (appt: AppointmentRecord) => Promise<void>;
  onCheckInAppointment: (
    appt: AppointmentRecord,
    feeAmount: number,
    diagnosis: string,
  ) => Promise<void>;
  onCloseAppointmentDates: (dates: string[], reason: string) => Promise<void>;
  onReopenAppointmentDate: (record: ClosedAppointmentDate) => Promise<void>;
  onSelectPatientHn: (hn: string) => void;
}

type DisplayMode = 'calendar' | 'list';
type ScopeMode = 'month' | 'today' | 'upcoming' | 'past' | 'by_date';

function getStatusDotClass(status: AppointmentStatus): string {
  switch (status) {
    case 'confirmed':
      return 'bg-[var(--accent)]';
    case 'scheduled':
      return 'bg-[var(--ink-subtle)]';
    case 'arrived':
      return 'bg-emerald-600 dark:bg-emerald-400';
    case 'missed':
      return 'bg-amber-600 dark:bg-amber-400';
    case 'cancelled':
      return 'bg-rose-600 dark:bg-rose-400';
  }
}

export function AppointmentsView({
  appointments,
  closedDates,
  loading,
  lastSavedAppointmentSignal,
  onOpenNewAppointment,
  onEditAppointment,
  onDuplicateNextAppointment,
  onDeleteAppointment,
  onCheckInAppointment,
  onCloseAppointmentDates,
  onReopenAppointmentDate,
  onSelectPatientHn,
}: AppointmentsViewProps) {
  const today = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();

  const [displayMode, setDisplayMode] = useState<DisplayMode>('calendar');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const [focusedDate, setFocusedDate] = useState<string | null>(null);

  const [scope, setScope] = useState<ScopeMode>('month');
  const [specificDate, setSpecificDate] = useState(today);
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [searchText, setSearchText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [closeDateModalOpen, setCloseDateModalOpen] = useState(false);
  const [closeModalInitialDate, setCloseModalInitialDate] = useState(today);
  const [reopeningDateId, setReopeningDateId] = useState<string | null>(null);

  useEffect(() => {
    if (!lastSavedAppointmentSignal?.date) return;
    const savedDate = lastSavedAppointmentSignal.date;
    const savedMonth = savedDate.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(savedMonth)) {
      setSelectedMonth(savedMonth);
      setFocusedDate(savedDate);
      setSpecificDate(savedDate);
      setStatusFilter('all');
      setSearchText('');
    }
  }, [lastSavedAppointmentSignal?.seq, lastSavedAppointmentSignal?.date]);

  const closedDatesMap = useMemo(() => {
    const map = new Map<string, ClosedAppointmentDate>();
    for (const item of closedDates) {
      map.set(item.date, item);
    }
    return map;
  }, [closedDates]);

  const monthClosedCount = useMemo(
    () => closedDates.filter((c) => c.date.startsWith(selectedMonth)).length,
    [closedDates, selectedMonth],
  );

  const todayCount = useMemo(
    () => appointments.filter((a) => a.appointmentDate === today).length,
    [appointments, today],
  );
  const upcomingCount = useMemo(
    () => appointments.filter((a) => a.appointmentDate >= today).length,
    [appointments, today],
  );
  const pastCount = useMemo(
    () => appointments.filter((a) => a.appointmentDate && a.appointmentDate < today).length,
    [appointments, today],
  );

  const monthAppointments = useMemo(() => {
    return appointments
      .filter((a) => a.appointmentDate.startsWith(selectedMonth))
      .sort((a, b) =>
        `${a.appointmentDate} ${a.appointmentTime}`.localeCompare(
          `${b.appointmentDate} ${b.appointmentTime}`,
        ),
      );
  }, [appointments, selectedMonth]);

  const monthAppointmentsByDate = useMemo(() => {
    const map = new Map<string, AppointmentRecord[]>();
    for (const a of monthAppointments) {
      const list = map.get(a.appointmentDate) ?? [];
      list.push(a);
      map.set(a.appointmentDate, list);
    }
    return map;
  }, [monthAppointments]);

  const monthStats = useMemo(() => {
    let pending = 0;
    let arrived = 0;
    for (const a of monthAppointments) {
      if (a.status === 'scheduled' || a.status === 'confirmed') pending += 1;
      if (a.status === 'arrived') arrived += 1;
    }
    return { total: monthAppointments.length, pending, arrived };
  }, [monthAppointments]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(selectedMonth),
    [selectedMonth],
  );

  const filteredAppointments = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    let base: AppointmentRecord[];
    if (displayMode === 'calendar') {
      base = focusedDate
        ? monthAppointments.filter((a) => a.appointmentDate === focusedDate)
        : monthAppointments;
    } else {
      base = appointments.filter((a) => {
        if (scope === 'month') return a.appointmentDate.startsWith(selectedMonth);
        if (scope === 'today') return a.appointmentDate === today;
        if (scope === 'upcoming') return a.appointmentDate >= today;
        if (scope === 'past') return Boolean(a.appointmentDate) && a.appointmentDate < today;
        if (scope === 'by_date') return a.appointmentDate === specificDate;
        return true;
      });
    }

    return base
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (q) {
          const procText = a.procedures.map((p) => getProcedureLabel(p)).join(' ');
          const hay =
            `${a.hn} ${a.patientName} ${a.phone} ${a.practitioner} ${a.notes} ${procText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const keyA = `${a.appointmentDate} ${a.appointmentTime}`;
        const keyB = `${b.appointmentDate} ${b.appointmentTime}`;
        return displayMode === 'list' && scope === 'past'
          ? keyB.localeCompare(keyA)
          : keyA.localeCompare(keyB);
      });
  }, [
    appointments,
    displayMode,
    focusedDate,
    monthAppointments,
    scope,
    selectedMonth,
    today,
    specificDate,
    statusFilter,
    searchText,
  ]);

  const handleCopyPhone = async (id: string, phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleCheckIn = async (appt: AppointmentRecord) => {
    setCheckingInId(appt.id);
    const defaultFee = appt.procedures.reduce((sum, code) => {
      const opt = PROCEDURE_OPTIONS.find((p) => p.code === code);
      return sum + (opt?.defaultFee ?? 0);
    }, 0);
    try {
      await onCheckInAppointment(appt, defaultFee, appt.notes || 'มารับบริการตามนัดหมาย');
    } finally {
      setCheckingInId(null);
    }
  };

  const handleMonthStep = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setFocusedDate(null);
  };

  const defaultNewApptDate =
    displayMode === 'calendar'
      ? focusedDate || (selectedMonth === currentMonthKey ? today : `${selectedMonth}-01`)
      : scope === 'by_date'
        ? specificDate
        : today;

  const focusedClosedInfo = focusedDate ? closedDatesMap.get(focusedDate) : undefined;

  const openCloseDateModal = (targetDate?: string) => {
    setCloseModalInitialDate(targetDate || defaultNewApptDate);
    setCloseDateModalOpen(true);
  };

  const handleQuickReopen = async (record: ClosedAppointmentDate) => {
    setReopeningDateId(record.id);
    try {
      await onReopenAppointmentDate(record);
    } finally {
      setReopeningDateId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + View Mode Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--ink-primary)] tracking-[-0.025em]">
            ตารางนัดหมายผู้ป่วย
          </h1>
          <p className="text-sm text-[var(--ink-muted)] mt-0.5">
            {displayMode === 'calendar'
              ? `ปฏิทินนัดหมายเดือน ${formatThaiMonthYear(selectedMonth)} · ทั้งหมด ${monthStats.total} นัด (รอรับบริการ ${monthStats.pending} · มาตามนัดแล้ว ${monthStats.arrived})${monthClosedCount > 0 ? ` · ปิดรับนัด ${monthClosedCount} วัน` : ''}`
              : 'จัดการวันเวลา เบอร์โทรติดต่อ แก้ไขตารางนัด ปิดวันงดรับนัด และส่งผู้ป่วยเข้าคิวรับบริการ'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-[var(--bento-cloud)] rounded-full">
            <button
              type="button"
              onClick={() => setDisplayMode('calendar')}
              className={`tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                displayMode === 'calendar'
                  ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              ปฏิทินทั้งเดือน
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('list')}
              className={`tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                displayMode === 'list'
                  ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              แบบรายการ
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCloseDateModal()}
            className="tactile-press inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-rose-800 dark:text-rose-200 bg-[var(--bento-rose)] hover:opacity-90 rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Ban className="w-4 h-4" />
            <span>ปิดวันนัดหมาย</span>
            {closedDates.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums">({closedDates.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenNewAppointment(defaultNewApptDate)}
            className="bento-pill-primary inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            เพิ่มนัดหมายใหม่
          </button>
        </div>
      </div>

      {/* Soft-Pop Pastel Bento Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 motion-stagger-1">
        <div className="bento-tile bg-[var(--bento-amber)] text-[var(--bento-ink)] p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[var(--bento-muted)]">
              นัดหมายเดือน {formatThaiMonthYear(selectedMonth)}
            </p>
            <p className="font-display text-3xl font-extrabold tabular-nums mt-1.5">
              {monthStats.total}{' '}
              <span className="text-xs font-semibold text-[var(--bento-muted)]">
                นัด · รอรับบริการ {monthStats.pending}
              </span>
            </p>
          </div>
          <div className="w-16 h-16 rounded-[18px] overflow-hidden shrink-0 shadow-xs bg-white/60">
            <img
              src="/src/assets/images/pranvej_compress_3d_1797929750630.jpg"
              alt="ลูกประคบสมุนไพรแพทย์แผนไทย"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="bento-tile bg-[var(--bento-mint)] text-[var(--bento-ink)] p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">มาตามนัด &amp; รับเข้าคิวแล้ว</p>
          <p className="font-display text-3xl font-extrabold tabular-nums mt-1.5">
            {monthStats.arrived}{' '}
            <span className="text-xs font-semibold text-[var(--bento-muted)]">
              ราย · วันนี้ {todayCount} นัด
            </span>
          </p>
        </div>

        <div className="bento-tile bg-[var(--bento-rose)] text-[var(--bento-ink)] p-5 flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[var(--bento-muted)]">วันปิดรับนัดในเดือนนี้</p>
            <p className="font-display text-3xl font-extrabold tabular-nums mt-1.5">
              {monthClosedCount}{' '}
              <span className="text-xs font-semibold text-[var(--bento-muted)]">วัน</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCloseDateModal()}
            className="tactile-press px-3.5 py-1.5 rounded-full bg-white/80 dark:bg-black/25 hover:bg-white text-[11px] font-bold whitespace-nowrap cursor-pointer"
          >
            จัดการวันปิดนัด
          </button>
        </div>
      </div>

      {/* Full Month Calendar Grid */}
      {displayMode === 'calendar' && (
        <div className="surface-card motion-stagger-1 rounded-[26px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() => handleMonthStep(shiftMonthKey(selectedMonth, -1))}
                  aria-label="เดือนก่อนหน้า"
                  className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  aria-label="เลือกเดือนปฏิทินนัดหมาย"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && handleMonthStep(e.target.value)}
                  className="px-2.5 py-1 text-sm font-mono bg-transparent text-[var(--ink-primary)] border-x border-[var(--border-hairline)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleMonthStep(shiftMonthKey(selectedMonth, 1))}
                  aria-label="เดือนถัดไป"
                  className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {selectedMonth !== currentMonthKey && (
                <button
                  type="button"
                  onClick={() => handleMonthStep(currentMonthKey)}
                  className="tactile-press px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-full hover:bg-[var(--accent-tint)] cursor-pointer"
                >
                  เดือนนี้
                </button>
              )}

              <span className="text-sm font-semibold text-[var(--ink-primary)] ml-1">
                {formatThaiMonthYear(selectedMonth)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                ยืนยันแล้ว
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--ink-subtle)]" />
                นัดหมาย
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                รับบริการแล้ว
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-600 dark:bg-amber-400" />
                ไม่มาตามนัด
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-100 dark:bg-rose-950 border border-rose-400 dark:border-rose-700" />
                ปิดรับนัด
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
                {THAI_SHORT_WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`py-2 text-center text-xs font-medium ${
                      idx === 0 || idx === 6
                        ? 'text-[var(--ink-subtle)] bg-[var(--surface-canvas)]/55'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div
                key={selectedMonth}
                className="motion-view-enter grid grid-cols-7 divide-x divide-y divide-[var(--border-subtle)]"
              >
                {calendarCells.map((cell, idx) => {
                  const dayItems = cell.inMonth
                    ? (monthAppointmentsByDate.get(cell.isoDate) ?? [])
                    : [];
                  const closedInfo = cell.inMonth ? closedDatesMap.get(cell.isoDate) : undefined;
                  const isCellToday = cell.isoDate === today;
                  const isFocused = focusedDate === cell.isoDate;
                  const isWeekend = idx % 7 === 0 || idx % 7 === 6;

                  return (
                    <div
                      key={cell.isoDate}
                      onClick={() => {
                        if (!cell.inMonth) return;
                        setFocusedDate((prev) => (prev === cell.isoDate ? null : cell.isoDate));
                      }}
                      className={`group min-h-[104px] sm:min-h-[120px] p-2 flex flex-col transition-colors ${
                        !cell.inMonth
                          ? 'bg-[var(--surface-canvas)]/70 text-[var(--ink-subtle)] opacity-45'
                          : isFocused
                            ? closedInfo
                              ? 'bg-rose-50 dark:bg-rose-950/50 ring-2 ring-inset ring-rose-600 cursor-pointer'
                              : 'bg-[var(--accent-tint)] ring-2 ring-inset ring-[var(--accent)] cursor-pointer'
                            : closedInfo
                              ? 'bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-50 dark:hover:bg-rose-950/45 cursor-pointer'
                              : isWeekend
                                ? 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] cursor-pointer'
                                : 'bg-[var(--surface-card)] hover:bg-[var(--surface-subtle)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <span
                          className={`inline-flex items-center justify-center text-xs font-mono tabular-nums ${
                            isCellToday && cell.inMonth
                              ? closedInfo
                                ? 'w-6 h-6 rounded-full bg-rose-700 text-white font-semibold shadow-2xs'
                                : 'w-6 h-6 rounded-full bg-[var(--accent)] text-white font-semibold shadow-2xs'
                              : cell.inMonth
                                ? closedInfo
                                  ? 'text-rose-800 dark:text-rose-300 font-semibold'
                                  : 'text-[var(--ink-primary)] font-medium'
                                : 'text-[var(--ink-subtle)]'
                          }`}
                        >
                          {cell.day}
                        </span>

                        {cell.inMonth && (
                          <div className="flex items-center gap-0.5">
                            {closedInfo ? (
                              <>
                                <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-400">
                                  ปิดนัด
                                </span>
                                <button
                                  type="button"
                                  disabled={reopeningDateId === closedInfo.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleQuickReopen(closedInfo);
                                  }}
                                  aria-label={`เปิดรับนัดวันที่ ${formatThaiDate(cell.isoDate)}`}
                                  title="เปิดรับนัดวันนี้อีกครั้ง"
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-rose-500 hover:text-[var(--accent)] hover:bg-[var(--surface-card)] rounded transition-opacity cursor-pointer"
                                >
                                  <CalendarCheck className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                {dayItems.length > 0 && (
                                  <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums mr-0.5">
                                    {dayItems.length} นัด
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCloseDateModal(cell.isoDate);
                                  }}
                                  aria-label={`ปิดรับนัดวันที่ ${formatThaiDate(cell.isoDate)}`}
                                  title="ปิดรับนัดวันนี้"
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[var(--ink-subtle)] hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition-opacity cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenNewAppointment(cell.isoDate);
                                  }}
                                  aria-label={`เพิ่มนัดหมายวันที่ ${formatThaiDate(cell.isoDate)}`}
                                  title="เพิ่มนัดหมายวันนี้"
                                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[var(--ink-subtle)] hover:text-[var(--accent)] hover:bg-[var(--accent-tint)] rounded transition-opacity cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {cell.inMonth && closedInfo && (
                        <div className="mb-1 px-1.5 py-0.5 rounded bg-rose-100/80 dark:bg-rose-950/80 border border-rose-200/80 dark:border-rose-800/80 text-[10px] font-medium text-rose-800 dark:text-rose-200 truncate">
                          {closedInfo.reason || 'ปิดรับนัดหมาย'}
                        </div>
                      )}

                      {cell.inMonth && dayItems.length > 0 && (
                        <div className="space-y-1 flex-1">
                          {dayItems.slice(0, closedInfo ? 2 : 3).map((appt) => (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditAppointment(appt);
                              }}
                              className="w-full text-left flex items-center gap-1.5 px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] hover:bg-[var(--accent-tint)] hover:border-[var(--accent-soft-border)] text-[11px] text-[var(--ink-primary)] transition-colors cursor-pointer"
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClass(appt.status)}`}
                              />
                              <span className="font-mono text-[var(--ink-subtle)] shrink-0 tabular-nums">
                                {appt.appointmentTime || '—'}
                              </span>
                              <span className="truncate font-medium">
                                {appt.patientName || 'ไม่ระบุชื่อ'}
                              </span>
                            </button>
                          ))}
                          {dayItems.length > (closedInfo ? 2 : 3) && (
                            <p className="text-[11px] text-[var(--accent)] font-semibold pl-1">
                              +อีก {dayItems.length - (closedInfo ? 2 : 3)} นัด
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Table (synchronized with Calendar or List Scope Controls) */}
      <div className="surface-card motion-stagger-2 rounded-[26px] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {displayMode === 'calendar' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                {focusedDate
                  ? `นัดหมาย${formatThaiDateFull(focusedDate)} (${filteredAppointments.length} นัด)`
                  : `รายการนัดหมายทั้งหมดในเดือน ${formatThaiMonthYear(selectedMonth)} (${filteredAppointments.length} นัด)`}
              </h2>
              {focusedDate && (
                <>
                  <button
                    type="button"
                    onClick={() => setFocusedDate(null)}
                    className="tactile-press px-3 py-1 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer"
                  >
                    แสดงทั้งเดือน
                  </button>
                  {focusedClosedInfo ? (
                    <>
                      <button
                        type="button"
                        disabled={reopeningDateId === focusedClosedInfo.id}
                        onClick={() => handleQuickReopen(focusedClosedInfo)}
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-[var(--accent-text)] bg-[var(--surface-card)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-tint)] rounded-full cursor-pointer disabled:opacity-50"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        {reopeningDateId === focusedClosedInfo.id
                          ? 'กำลังเปิดรับนัด...'
                          : 'เปิดรับนัดวันนี้อีกครั้ง'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCloseDateModal(focusedDate)}
                        className="tactile-press px-3 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 rounded-full cursor-pointer"
                      >
                        แก้ไขเหตุผลปิดนัด
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenNewAppointment(focusedDate)}
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                        เพิ่มนัดวันนี้
                      </button>
                      <button
                        type="button"
                        onClick={() => openCloseDateModal(focusedDate)}
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 border border-rose-200/80 dark:border-rose-900/70 rounded-full cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        ปิดรับนัดวันนี้
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg overflow-x-auto max-w-full">
                {(
                  [
                    { key: 'month', label: `ทั้งเดือน (${monthAppointments.length})` },
                    { key: 'today', label: `วันนี้ (${todayCount})` },
                    { key: 'upcoming', label: `กำลังจะมาถึง (${upcomingCount})` },
                    { key: 'past', label: `ดูนัดย้อนหลัง (${pastCount})` },
                    { key: 'by_date', label: 'เลือกวันที่' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setScope(item.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      scope === item.key
                        ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {scope === 'month' && (
                <input
                  type="month"
                  aria-label="เลือกเดือน"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              {scope === 'by_date' && (
                <input
                  type="date"
                  aria-label="เลือกวันที่"
                  value={specificDate}
                  onChange={(e) => e.target.value && setSpecificDate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
                />
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AppointmentStatus)}
              className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] rounded-full bg-[var(--bento-cloud)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">ทุกสถานะนัดหมาย</option>
              {(Object.keys(APPOINTMENT_STATUS_LABELS) as AppointmentStatus[]).map((st) => (
                <option key={st} value={st}>
                  {APPOINTMENT_STATUS_LABELS[st].label}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาชื่อ, HN, เบอร์โทร..."
                className="w-full sm:w-60 pl-9 pr-4 py-2 text-xs bg-[var(--bento-cloud)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        {displayMode === 'calendar' && focusedDate && focusedClosedInfo && (
          <div className="px-4 py-2.5 bg-rose-50/90 dark:bg-rose-950/50 border-b border-rose-200/80 dark:border-rose-900/70 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <Ban className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                <strong>วันที่ {formatThaiDate(focusedDate)} ปิดรับนัดหมาย</strong>
                {focusedClosedInfo.reason ? ` · เหตุผล: ${focusedClosedInfo.reason}` : ''}
              </span>
            </div>
            <span className="text-[11px] text-rose-700 dark:text-rose-300">
              ไม่สามารถสร้างนัดหมายใหม่ในวันนี้ได้จนกว่าจะเปิดรับนัดอีกครั้ง
            </span>
          </div>
        )}

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 bg-[var(--surface-subtle)] rounded-md" />
            ))}
          </div>
        ) : filteredAppointments.length === 0 ? (
          <div className="px-6 py-12 text-center">
            {displayMode === 'calendar' && focusedDate && focusedClosedInfo ? (
              <>
                <p className="text-sm font-medium text-rose-900 dark:text-rose-200">
                  วันที่ {formatThaiDate(focusedDate)} ปิดรับนัดหมายไว้
                </p>
                <p className="text-xs text-[var(--ink-subtle)] mt-1">
                  {focusedClosedInfo.reason
                    ? `หมายเหตุ: ${focusedClosedInfo.reason}`
                    : 'ไม่มีรายการนัดหมายและงดรับนัดเพิ่มเติมในวันนี้'}
                </p>
                <button
                  type="button"
                  disabled={reopeningDateId === focusedClosedInfo.id}
                  onClick={() => handleQuickReopen(focusedClosedInfo)}
                  className="tactile-press mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer disabled:opacity-50"
                >
                  <CalendarCheck className="w-4 h-4" />
                  เปิดรับนัดวันนี้อีกครั้ง
                </button>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-[var(--ink-primary)]">ไม่พบรายการนัดหมายในช่วงเวลานี้</p>
                <p className="text-xs text-[var(--ink-muted)] mt-1">
                  คลิกวันที่บนปฏิทินเพื่อเพิ่มนัดหมาย ปิดวันงดรับนัด หรือสลับเดือนด้านบนเพื่อดูประวัติการนัดหมาย
                </p>
                <button
                  type="button"
                  onClick={() => onOpenNewAppointment(defaultNewApptDate)}
                  className="tactile-press mt-4 inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-full shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  เพิ่มนัดหมายใหม่
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink-subtle)]">
                  <th className="py-3 px-4 whitespace-nowrap">วันที่ / เวลานัด</th>
                  <th className="py-3 px-4 whitespace-nowrap">HN / ผู้ป่วย</th>
                  <th className="py-3 px-4 whitespace-nowrap">เบอร์โทรศัพท์</th>
                  <th className="py-3 px-4">หัตถการที่นัด · สิทธิ</th>
                  <th className="py-3 px-4 whitespace-nowrap">แพทย์รับผิดชอบ</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredAppointments.map((a) => (
                  <tr key={a.id} className="hover:bg-[var(--surface-subtle)]/75 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap tabular-nums">
                      <p className="text-xs font-semibold text-[var(--ink-primary)]">
                        {formatThaiDate(a.appointmentDate)}
                      </p>
                      <p className="text-xs font-mono text-[var(--ink-subtle)] mt-0.5">
                        {a.appointmentTime ? `${a.appointmentTime} น.` : 'ไม่ระบุเวลา'}
                      </p>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => a.hn && onSelectPatientHn(a.hn)}
                        disabled={!a.hn}
                        className={`text-left group ${a.hn ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <p
                          className={`font-medium text-[var(--ink-primary)] ${
                            a.hn ? 'group-hover:text-[var(--accent)] transition-colors' : ''
                          }`}
                        >
                          {a.patientName || 'ไม่ระบุชื่อ'}
                        </p>
                        <p className="text-xs font-mono text-[var(--ink-subtle)] mt-0.5">{a.hn || '—'}</p>
                      </button>
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      {a.phone ? (
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={`tel:${a.phone}`}
                            className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--accent-text)] hover:underline tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            {a.phone}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(a.id, a.phone)}
                            aria-label="คัดลอกเบอร์โทร"
                            className="p-1 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] rounded cursor-pointer"
                          >
                            {copiedId === a.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top max-w-xs">
                      <p className="text-xs font-medium text-[var(--ink-primary)] leading-relaxed">
                        {a.procedures.length > 0
                          ? a.procedures.map((p) => getProcedureLabel(p, true)).join(' · ')
                          : 'ยังไม่ระบุหัตถการ'}
                      </p>
                      <p className="text-xs text-[var(--ink-subtle)] mt-0.5 truncate">
                        {getCoverageLabel(a.coverageType, true)}
                        {a.notes ? ` · ${a.notes}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-[var(--ink-muted)] whitespace-nowrap">
                      {a.practitioner || '—'}
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span className={`text-xs font-medium ${APPOINTMENT_STATUS_LABELS[a.status].textClass}`}>
                        {APPOINTMENT_STATUS_LABELS[a.status].label}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {(a.status === 'scheduled' || a.status === 'confirmed') && (
                          <button
                            type="button"
                            disabled={checkingInId === a.id}
                            onClick={() => handleCheckIn(a)}
                            className="tactile-press inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer disabled:opacity-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            รับเข้าคิว
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDuplicateNextAppointment(a)}
                          title="คัดลอกรายละเอียดผู้ป่วยเพื่อนัดครั้งถัดไป"
                          aria-label={`คัดลอกเพื่อนัดครั้งถัดไป ${a.patientName || 'ผู้ป่วย'}`}
                          className="tactile-press inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] bg-[var(--surface-subtle)] hover:bg-[var(--accent-tint)] hover:text-[var(--accent-text)] rounded-full cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">นัดต่อ</span>
                        </button>
                        {a.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => onEditAppointment(a)}
                            aria-label={`แก้ไขนัดหมาย ${a.patientName}`}
                            className="p-1.5 text-[var(--ink-subtle)] hover:text-[var(--accent)] hover:bg-[var(--surface-subtle)] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteAppointment(a)}
                          aria-label={`ลบนัดหมาย ${a.patientName}`}
                          className="p-1.5 text-[var(--ink-subtle)] hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <CloseAppointmentDateModal
        open={closeDateModalOpen}
        initialDate={closeModalInitialDate}
        closedDates={closedDates}
        appointments={appointments}
        onClose={() => setCloseDateModalOpen(false)}
        onSaveClosedDates={onCloseAppointmentDates}
        onReopenDate={onReopenAppointmentDate}
      />
    </div>
  );
}
