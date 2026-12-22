import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Database,
  Download,
  Edit3,
  List,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AppointmentRecord,
  CoverageType,
  VisitRecord,
  VisitStatus,
} from '../types/clinic';
import {
  COVERAGE_OPTIONS,
  SOURCE_LABELS,
  VISIT_STATUS_LABELS,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import {
  THAI_SHORT_WEEKDAYS,
  buildMonthCalendarCells,
  formatCurrencyTHB,
  formatThaiDate,
  formatThaiDateFull,
  formatThaiMonthYear,
  getCurrentMonthKey,
  getTodayISO,
  shiftDateISO,
  shiftMonthKey,
} from '../lib/dateUtils';
import { exportVisitsToCsv } from '../lib/exportUtils';

interface DailyVisitsViewProps {
  visits: VisitRecord[];
  appointments: AppointmentRecord[];
  loading: boolean;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onOpenNewVisit: () => void;
  onEditVisit: (visit: VisitRecord) => void;
  onScheduleFollowUp: (visit: VisitRecord) => void;
  onDeleteVisit: (visit: VisitRecord) => Promise<void>;
  onQuickStatusChange: (visit: VisitRecord, nextStatus: VisitStatus) => Promise<void>;
  onSelectPatientHn: (hn: string) => void;
  onGoToAppointments: () => void;
  canLoadSample: boolean;
  loadingSample: boolean;
  onLoadSampleData: () => Promise<void>;
}

type ViewMode = 'month' | 'day';

function getVolumeWidthClass(active: number, maxActive: number): string {
  if (active <= 0 || maxActive <= 0) return 'w-0';
  const ratio = active / maxActive;
  if (ratio >= 0.8) return 'w-full';
  if (ratio >= 0.55) return 'w-3/4';
  if (ratio >= 0.3) return 'w-1/2';
  return 'w-1/4';
}

export function DailyVisitsView({
  visits,
  appointments,
  loading,
  selectedDate,
  onChangeDate,
  onOpenNewVisit,
  onEditVisit,
  onScheduleFollowUp,
  onDeleteVisit,
  onQuickStatusChange,
  onSelectPatientHn,
  onGoToAppointments,
  canLoadSample,
  loadingSample,
  onLoadSampleData,
}: DailyVisitsViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [calendarDayFilter, setCalendarDayFilter] = useState<string | null>(null);
  const [showCalendarGrid, setShowCalendarGrid] = useState(true);
  const [showUndatedOnly, setShowUndatedOnly] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | VisitStatus>('all');
  const [coverageFilter, setCoverageFilter] = useState<'all' | CoverageType>('all');
  const [searchText, setSearchText] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const today = getTodayISO();
  const currentMonthKey = getCurrentMonthKey();
  const selectedMonth = selectedDate.slice(0, 7);

  // Build interactive 7-day week strip (Sun..Sat) around active date
  const weekStripDays = useMemo(() => {
    const anchor = calendarDayFilter || selectedDate || today;
    const [y, m, d] = anchor.split('-').map(Number);
    const dt = y && m && d ? new Date(y, m - 1, d) : new Date();
    const dow = dt.getDay();
    const sundayIso = shiftDateISO(anchor, -dow);
    return Array.from({ length: 7 }, (_, i) => {
      const iso = shiftDateISO(sundayIso, i);
      const dayNum = Number(iso.slice(8, 10));
      return {
        iso,
        weekday: THAI_SHORT_WEEKDAYS[i],
        dayNum,
      };
    });
  }, [calendarDayFilter, selectedDate, today]);

  const weekVisitCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of visits) {
      if (v.status === 'cancelled' || !v.visitDate) continue;
      map.set(v.visitDate, (map.get(v.visitDate) ?? 0) + 1);
    }
    return map;
  }, [visits]);

  const handleChangeMonth = (nextMonth: string) => {
    setCalendarDayFilter(null);
    setShowUndatedOnly(false);
    if (nextMonth === currentMonthKey) {
      onChangeDate(today);
    } else {
      onChangeDate(`${nextMonth}-01`);
    }
  };

  const undatedVisits = useMemo(
    () => visits.filter((v) => !v.visitDate),
    [visits],
  );

  // All visits belonging to the currently selected month (for calendar summary)
  const monthVisits = useMemo(() => {
    return visits
      .filter((v) => v.visitDate.startsWith(selectedMonth))
      .sort((a, b) => {
        const dateCmp = b.visitDate.localeCompare(a.visitDate);
        if (dateCmp !== 0) return dateCmp;
        return b.visitTime.localeCompare(a.visitTime);
      });
  }, [visits, selectedMonth]);

  // Day-by-day aggregation for the monthly calendar cells
  const dayStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; active: number; procedures: number; fee: number }>();
    for (const v of monthVisits) {
      const existing = map.get(v.visitDate) ?? { total: 0, active: 0, procedures: 0, fee: 0 };
      existing.total += 1;
      if (v.status !== 'cancelled') {
        existing.active += 1;
        existing.procedures += v.procedures.length;
        existing.fee += v.feeAmount;
      }
      map.set(v.visitDate, existing);
    }
    return map;
  }, [monthVisits]);

  const maxDayActive = useMemo(() => {
    let max = 0;
    for (const stats of dayStatsMap.values()) {
      if (stats.active > max) max = stats.active;
    }
    return max;
  }, [dayStatsMap]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(selectedMonth),
    [selectedMonth],
  );

  // Active visits list according to mode (whole month, pinned day in month, undated, or single day)
  const scopedVisits = useMemo(() => {
    if (viewMode === 'day') {
      return visits
        .filter((v) => v.visitDate === selectedDate)
        .sort((a, b) => a.visitTime.localeCompare(b.visitTime));
    }
    if (showUndatedOnly) {
      return undatedVisits;
    }
    if (calendarDayFilter) {
      return monthVisits
        .filter((v) => v.visitDate === calendarDayFilter)
        .sort((a, b) => a.visitTime.localeCompare(b.visitTime));
    }
    return monthVisits;
  }, [viewMode, visits, selectedDate, showUndatedOnly, undatedVisits, calendarDayFilter, monthVisits]);

  const activeScopedVisits = useMemo(
    () => scopedVisits.filter((v) => v.status !== 'cancelled'),
    [scopedVisits],
  );

  const scopedAppointmentsCount = useMemo(() => {
    if (viewMode === 'day') {
      return appointments.filter(
        (a) =>
          a.appointmentDate === selectedDate &&
          (a.status === 'scheduled' || a.status === 'confirmed'),
      ).length;
    }
    if (calendarDayFilter) {
      return appointments.filter(
        (a) =>
          a.appointmentDate === calendarDayFilter &&
          (a.status === 'scheduled' || a.status === 'confirmed'),
      ).length;
    }
    return appointments.filter(
      (a) =>
        a.appointmentDate.startsWith(selectedMonth) &&
        (a.status === 'scheduled' || a.status === 'confirmed'),
    ).length;
  }, [appointments, viewMode, selectedDate, calendarDayFilter, selectedMonth]);

  const filteredVisits = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return scopedVisits.filter((v) => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (coverageFilter !== 'all' && v.coverageType !== coverageFilter) return false;
      if (q) {
        const procText = v.procedures.map((p) => getProcedureLabel(p)).join(' ');
        const hay = `${v.hn} ${v.patientName} ${v.phone} ${v.diagnosis} ${v.practitioner} ${procText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedVisits, statusFilter, coverageFilter, searchText]);

  const totalProcedures = useMemo(
    () => activeScopedVisits.reduce((sum, v) => sum + v.procedures.length, 0),
    [activeScopedVisits],
  );

  const totalFee = useMemo(
    () => activeScopedVisits.reduce((sum, v) => sum + v.feeAmount, 0),
    [activeScopedVisits],
  );

  const topCoverage = useMemo(() => {
    if (activeScopedVisits.length === 0) return '—';
    const counts = new Map<CoverageType, number>();
    for (const v of activeScopedVisits) {
      counts.set(v.coverageType, (counts.get(v.coverageType) ?? 0) + 1);
    }
    let best: CoverageType = 'UC';
    let max = -1;
    for (const [k, c] of counts.entries()) {
      if (c > max) {
        max = c;
        best = k;
      }
    }
    return `${getCoverageLabel(best, true)} (${max})`;
  }, [activeScopedVisits]);

  const activeDaysInMonth = useMemo(() => dayStatsMap.size, [dayStatsMap]);

  const handleConfirmDelete = async (visit: VisitRecord) => {
    setDeletingId(visit.id);
    try {
      await onDeleteVisit(visit);
    } finally {
      setDeletingId(null);
    }
  };

  const isToday = selectedDate === today;
  const isCurrentMonth = selectedMonth === currentMonthKey;

  const scopeLabel =
    viewMode === 'day'
      ? formatThaiDateFull(selectedDate)
      : showUndatedOnly
        ? 'รายการที่ไม่ได้ระบุวันที่รับบริการ'
        : calendarDayFilter
          ? `${formatThaiDateFull(calendarDayFilter)} (กรองจากเดือน ${formatThaiMonthYear(selectedMonth)})`
          : `ภาพรวมทั้งเดือน ${formatThaiMonthYear(selectedMonth)} · มีผู้รับบริการ ${activeDaysInMonth} วัน`;

  const showDateColumn = viewMode === 'month' && !calendarDayFilter;

  const exportFileName =
    viewMode === 'day'
      ? `ผู้รับบริการ_${selectedDate}.csv`
      : calendarDayFilter
        ? `ผู้รับบริการ_${calendarDayFilter}.csv`
        : `ผู้รับบริการ_เดือน_${selectedMonth}.csv`;

  return (
    <div className="space-y-6">
      {/* Top Soft-Pop Bento Hero Row: Lavender 3D Pulse Card + Interactive 7-Day Week Strip */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Lavender Daily Pulse Banner */}
        <div className="xl:col-span-7 bento-tile bg-[var(--bento-lavender)] text-[var(--bento-ink)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 overflow-hidden">
          <div className="space-y-3 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/75 dark:bg-black/25 text-[11px] font-bold">
                {viewMode === 'month' ? 'โหมดภาพรวมทั้งเดือน' : 'โหมดรายวัน'}
              </span>
              {scopedVisits.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportVisitsToCsv(exportFileName, scopedVisits)}
                  className="tactile-press inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold bg-white/75 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 rounded-full whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Download className="w-3 h-3" />
                  ส่งออก CSV
                </button>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-[30px] font-extrabold tracking-[-0.03em] leading-tight">
                ทะเบียนผู้มารับบริการ
              </h1>
              <p className="text-xs sm:text-sm text-[var(--bento-muted)] mt-1 leading-relaxed">
                {scopeLabel}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onOpenNewVisit}
                className="bento-pill-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                ลงทะเบียนผู้รับบริการ
              </button>

              {/* Month / Day Mode Switcher */}
              <div className="inline-flex items-center gap-1 p-1 bg-white/65 dark:bg-black/25 rounded-full">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('month');
                    setShowUndatedOnly(false);
                  }}
                  className={`tactile-press inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-full whitespace-nowrap cursor-pointer ${
                    viewMode === 'month'
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                      : 'text-[var(--bento-muted)] hover:text-[var(--bento-ink)]'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  ทั้งเดือน
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('day');
                    if (calendarDayFilter) {
                      onChangeDate(calendarDayFilter);
                      setCalendarDayFilter(null);
                    }
                    setShowUndatedOnly(false);
                  }}
                  className={`tactile-press inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-full whitespace-nowrap cursor-pointer ${
                    viewMode === 'day'
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                      : 'text-[var(--bento-muted)] hover:text-[var(--bento-ink)]'
                  }`}
                >
                  <List className="w-3 h-3" />
                  รายวัน
                </button>
              </div>
            </div>
          </div>

          <div className="hidden sm:block w-32 h-32 rounded-[24px] overflow-hidden shrink-0 shadow-md bg-white/60 soft-float">
            <img
              src="/src/assets/images/pranvej_botanical_3d_1797929749004.jpg"
              alt="สมุนไพรคลินิก LAZY แพทย์แผนไทย"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Interactive 7-Day Horizontal Week Strip + Date Picker */}
        <div className="xl:col-span-5 surface-card rounded-[28px] p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display text-sm font-bold text-[var(--ink-primary)]">
              เลือกวันอย่างรวดเร็ว
            </p>
            <div className="flex items-center gap-1.5">
              {viewMode === 'month' ? (
                <>
                  <div className="inline-flex items-center bg-[var(--bento-cloud)] rounded-full overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleChangeMonth(shiftMonthKey(selectedMonth, -1))}
                      aria-label="เดือนก่อนหน้า"
                      className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <input
                      type="month"
                      aria-label="เลือกเดือน"
                      value={selectedMonth}
                      onChange={(e) => e.target.value && handleChangeMonth(e.target.value)}
                      className="px-1.5 py-1 text-xs font-mono font-semibold bg-transparent text-[var(--ink-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleChangeMonth(shiftMonthKey(selectedMonth, 1))}
                      aria-label="เดือนถัดไป"
                      className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  {!isCurrentMonth && (
                    <button
                      type="button"
                      onClick={() => handleChangeMonth(currentMonthKey)}
                      className="tactile-press px-3 py-1.5 text-[11px] font-bold rounded-full bg-[var(--bento-lavender-soft)] text-[var(--ink-primary)] cursor-pointer"
                    >
                      เดือนนี้
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="inline-flex items-center bg-[var(--bento-cloud)] rounded-full overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onChangeDate(shiftDateISO(selectedDate, -1))}
                      aria-label="วันก่อนหน้า"
                      className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <input
                      type="date"
                      aria-label="เลือกวันที่"
                      value={selectedDate}
                      onChange={(e) => e.target.value && onChangeDate(e.target.value)}
                      className="px-1.5 py-1 text-xs font-mono font-semibold bg-transparent text-[var(--ink-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onChangeDate(shiftDateISO(selectedDate, 1))}
                      aria-label="วันถัดไป"
                      className="px-2.5 py-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  {!isToday && (
                    <button
                      type="button"
                      onClick={() => onChangeDate(today)}
                      className="tactile-press px-3 py-1.5 text-[11px] font-bold rounded-full bg-[var(--bento-lavender-soft)] text-[var(--ink-primary)] cursor-pointer"
                    >
                      วันนี้
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {weekStripDays.map((d) => {
              const activeIso = viewMode === 'day' ? selectedDate : calendarDayFilter || selectedDate;
              const isSelected = d.iso === activeIso;
              const isDayToday = d.iso === today;
              const visitCount = weekVisitCounts.get(d.iso) ?? 0;

              return (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => {
                    setShowUndatedOnly(false);
                    onChangeDate(d.iso);
                    if (viewMode === 'month') {
                      setCalendarDayFilter((prev) => (prev === d.iso ? null : d.iso));
                    }
                  }}
                  className={`tactile-press flex flex-col items-center justify-center py-2.5 rounded-[20px] cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-md scale-[1.03]'
                      : isDayToday
                        ? 'bg-[var(--bento-lavender-soft)] text-[var(--ink-primary)] ring-1 ring-[var(--accent)]/40'
                        : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:bg-[var(--bento-lavender-soft)]'
                  }`}
                >
                  <span
                    className={`text-[10px] font-semibold ${
                      isSelected ? 'opacity-80' : 'text-[var(--ink-subtle)]'
                    }`}
                  >
                    {d.weekday}
                  </span>
                  <span className="font-display text-sm font-extrabold tabular-nums mt-0.5">
                    {d.dayNum}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1 ${
                      visitCount > 0
                        ? isSelected
                          ? 'bg-[var(--bento-mint)]'
                          : 'bg-[var(--accent)]'
                        : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4 Color-Blocked Soft-Pop Pastel Bento KPI Cards */}
      <div className="motion-stagger-1 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bento-tile bg-[var(--bento-cloud)] text-[var(--bento-ink)] p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">
            {viewMode === 'month' && !calendarDayFilter
              ? 'ผู้รับบริการทั้งเดือน'
              : 'ผู้รับบริการ (ไม่รวมยกเลิก)'}
          </p>
          <p className="font-display text-3xl sm:text-[34px] font-extrabold tracking-tight tabular-nums mt-2">
            {activeScopedVisits.length}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">ราย</span>
          </p>
        </div>

        <div className="bento-tile bg-[var(--bento-sky)] text-[var(--bento-ink)] p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">จำนวนหัตถการรวม</p>
          <p className="font-display text-3xl sm:text-[34px] font-extrabold tracking-tight tabular-nums mt-2">
            {totalProcedures}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">หัตถการ</span>
          </p>
        </div>

        <div className="bento-tile bg-[var(--bento-amber)] text-[var(--bento-ink)] p-5 flex flex-col justify-between">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">มูลค่าบริการ · สิทธิหลัก</p>
          <div className="mt-2">
            <p className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight tabular-nums truncate">
              {formatCurrencyTHB(totalFee)} บ.
            </p>
            <p className="text-[11px] font-semibold text-[var(--bento-muted)] mt-0.5 truncate">
              {topCoverage}
            </p>
          </div>
        </div>

        <div className="bento-tile bg-[var(--bento-mint)] text-[var(--bento-ink)] p-5 flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[var(--bento-muted)]">
              {viewMode === 'month' && !calendarDayFilter
                ? 'นัดหมายรอรับบริการเดือนนี้'
                : 'นัดหมายรอรับบริการวันนี้'}
            </p>
            <p className="font-display text-3xl sm:text-[34px] font-extrabold tracking-tight tabular-nums mt-2">
              {scopedAppointmentsCount}{' '}
              <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">นัด</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToAppointments}
            className="tactile-press px-3 py-1.5 rounded-full bg-white/80 dark:bg-black/25 hover:bg-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            ดูตารางนัด
          </button>
        </div>
      </div>

      {/* Monthly Calendar Overview Grid (shown in Month mode) */}
      {viewMode === 'month' && (
        <div className="surface-card motion-stagger-2 rounded-[26px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                ปฏิทินสรุปรายวัน · {formatThaiMonthYear(selectedMonth)}
              </h2>
              <span className="text-xs text-[var(--ink-subtle)]">
                (คลิกวันที่เพื่อดูรายชื่อเฉพาะวันนั้น)
              </span>
            </div>

            <div className="flex items-center gap-2">
              {undatedVisits.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowUndatedOnly((prev) => !prev);
                    setCalendarDayFilter(null);
                  }}
                  className={`tactile-press px-2.5 py-1 text-xs font-medium rounded-full border cursor-pointer ${
                    showUndatedOnly
                      ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--accent-text)]'
                      : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  ไม่ระบุวันที่ ({undatedVisits.length})
                </button>
              )}

              {(calendarDayFilter || showUndatedOnly) && (
                <button
                  type="button"
                  onClick={() => {
                    setCalendarDayFilter(null);
                    setShowUndatedOnly(false);
                  }}
                  className="tactile-press px-3 py-1 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer"
                >
                  แสดงทั้งเดือน
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowCalendarGrid((prev) => !prev)}
                className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] rounded-md cursor-pointer"
              >
                {showCalendarGrid ? (
                  <>
                    ซ่อนปฏิทิน
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    แสดงปฏิทิน
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showCalendarGrid && (
            <div>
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
                  const stats = cell.inMonth ? dayStatsMap.get(cell.isoDate) : undefined;
                  const isCellToday = cell.isoDate === today;
                  const isSelected = calendarDayFilter === cell.isoDate;
                  const isWeekend = idx % 7 === 0 || idx % 7 === 6;

                  return (
                    <button
                      key={cell.isoDate}
                      type="button"
                      disabled={!cell.inMonth}
                      onClick={() => {
                        if (!cell.inMonth) return;
                        setShowUndatedOnly(false);
                        setCalendarDayFilter((prev) =>
                          prev === cell.isoDate ? null : cell.isoDate,
                        );
                        onChangeDate(cell.isoDate);
                      }}
                      className={`min-h-[72px] sm:min-h-[82px] p-2 text-left flex flex-col justify-between transition-colors ${
                        !cell.inMonth
                          ? 'bg-[var(--surface-canvas)]/70 text-[var(--ink-subtle)] opacity-45 cursor-default'
                          : isSelected
                            ? 'bg-[var(--accent-tint)] ring-2 ring-inset ring-[var(--accent)] cursor-pointer'
                            : stats
                              ? isWeekend
                                ? 'bg-[var(--surface-subtle)] hover:bg-[var(--accent-tint)] cursor-pointer'
                                : 'bg-[var(--surface-card)] hover:bg-[var(--accent-tint)] cursor-pointer'
                              : isWeekend
                                ? 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] cursor-pointer'
                                : 'bg-[var(--surface-card)] hover:bg-[var(--surface-subtle)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center justify-center text-xs font-mono tabular-nums ${
                            isCellToday && cell.inMonth
                              ? 'w-6 h-6 rounded-full bg-[var(--accent)] text-white font-semibold shadow-2xs'
                              : cell.inMonth
                                ? 'text-[var(--ink-primary)] font-medium'
                                : 'text-[var(--ink-subtle)]'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {stats && stats.total > 0 && (
                          <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                            {stats.active} ราย
                          </span>
                        )}
                      </div>

                      {cell.inMonth && stats && stats.active > 0 && (
                        <div className="mt-1.5">
                          <div className="hidden sm:block">
                            <p className="text-[11px] text-[var(--ink-subtle)] tabular-nums truncate">
                              {stats.procedures} หัตถการ
                            </p>
                            {stats.fee > 0 && (
                              <p className="text-[11px] font-mono text-[var(--ink-muted)] tabular-nums truncate">
                                {formatCurrencyTHB(stats.fee)} บ.
                              </p>
                            )}
                          </div>
                          <div className="h-[3px] w-full bg-[var(--border-hairline)] rounded-full overflow-hidden mt-1.5">
                            <div
                              className={`h-full bg-[var(--accent)] rounded-full ${getVolumeWidthClass(stats.active, maxDayActive)}`}
                            />
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter & Search Toolbar + Patient Table */}
      <div className="surface-card motion-stagger-3 rounded-[26px] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[var(--bento-cloud)] rounded-full self-start overflow-x-auto max-w-full">
            {(
              [
                { key: 'all', label: `ทั้งหมด (${scopedVisits.length})` },
                { key: 'waiting', label: 'รอรับบริการ' },
                { key: 'in_progress', label: 'กำลังทำหัตถการ' },
                { key: 'completed', label: 'เสร็จสิ้น' },
                { key: 'cancelled', label: 'ยกเลิก' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`tactile-press px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <select
              value={coverageFilter}
              onChange={(e) => setCoverageFilter(e.target.value as 'all' | CoverageType)}
              className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] rounded-full bg-[var(--bento-cloud)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">ทุกประเภทสิทธิการรักษา</option>
              {COVERAGE_OPTIONS.map((cov) => (
                <option key={cov.code} value={cov.code}>
                  {cov.shortLabel}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหา HN, ชื่อ, เบอร์โทร, หัตถการ..."
                className="w-full sm:w-64 pl-9 pr-4 py-2 text-xs bg-[var(--bento-cloud)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 bg-[var(--surface-subtle)] rounded-md" />
            ))}
          </div>
        ) : filteredVisits.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              {scopedVisits.length === 0
                ? viewMode === 'month' && !calendarDayFilter
                  ? `ยังไม่มีบันทึกผู้มารับบริการในเดือน ${formatThaiMonthYear(selectedMonth)}`
                  : `ยังไม่มีบันทึกผู้มารับบริการในวันที่ ${formatThaiDateFull(calendarDayFilter || selectedDate)}`
                : 'ไม่พบรายชื่อผู้รับบริการที่ตรงกับตัวกรอง'}
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1.5 max-w-md mx-auto">
              คุณสามารถลงทะเบียนผู้รับบริการใหม่ ดึงผู้ป่วยจากระบบ HIS/OPD หรือเปลี่ยนเดือนด้านบนเพื่อดูข้อมูลย้อนหลัง
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenNewVisit}
                className="bento-pill-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                ลงทะเบียนผู้รับบริการ
              </button>
              {calendarDayFilter && (
                <button
                  type="button"
                  onClick={() => setCalendarDayFilter(null)}
                  className="tactile-press inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer"
                >
                  ดูรายการทั้งหมดในเดือนนี้
                </button>
              )}
              {canLoadSample && (
                <button
                  type="button"
                  onClick={onLoadSampleData}
                  disabled={loadingSample}
                  className="tactile-press inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full cursor-pointer disabled:opacity-60"
                >
                  <Database className="w-4 h-4 text-[var(--accent)]" />
                  {loadingSample ? 'กำลังโหลดข้อมูลตัวอย่าง...' : 'โหลดข้อมูลตัวอย่างคลินิก'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink-subtle)]">
                  <th className="py-3 px-4 whitespace-nowrap">
                    {showDateColumn ? 'วันที่ / เวลา' : 'เวลา'}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">HN / ผู้มารับบริการ</th>
                  <th className="py-3 px-4 whitespace-nowrap">สิทธิการรักษา</th>
                  <th className="py-3 px-4">หัตถการที่รับบริการ &amp; อาการ</th>
                  <th className="py-3 px-4 whitespace-nowrap">แพทย์ผู้รักษา</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">ค่าบริการ</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {filteredVisits.map((v) => (
                  <tr key={v.id} className="hover:bg-[var(--surface-subtle)]/75 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap tabular-nums">
                      {showDateColumn ? (
                        <>
                          <p className="text-xs font-medium text-[var(--ink-primary)]">
                            {formatThaiDate(v.visitDate)}
                          </p>
                          <p className="text-xs font-mono text-[var(--ink-subtle)] mt-0.5">
                            {v.visitTime || '—'}
                          </p>
                        </>
                      ) : (
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          {v.visitTime || '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => v.hn && onSelectPatientHn(v.hn)}
                        disabled={!v.hn}
                        className={`text-left group ${v.hn ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <p
                          className={`font-medium text-[var(--ink-primary)] ${
                            v.hn ? 'group-hover:text-[var(--accent)] transition-colors' : ''
                          }`}
                        >
                          {v.patientName || 'ไม่ระบุชื่อ'}
                        </p>
                        <p className="text-xs text-[var(--ink-subtle)] font-mono tabular-nums mt-0.5">
                          {v.hn || '—'}
                          {v.phone ? ` · ${v.phone}` : ''}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <p className="text-xs font-medium text-[var(--ink-primary)]">
                        {getCoverageLabel(v.coverageType, true)}
                      </p>
                      <p className="text-[11px] text-[var(--ink-subtle)] mt-0.5">{SOURCE_LABELS[v.source]}</p>
                    </td>
                    <td className="py-3 px-4 align-top max-w-xs">
                      <p className="text-xs font-medium text-[var(--ink-primary)] leading-relaxed">
                        {v.procedures.length > 0
                          ? v.procedures.map((p) => getProcedureLabel(p, true)).join(' · ')
                          : 'ยังไม่ระบุหัตถการ'}
                      </p>
                      {v.diagnosis && (
                        <p className="text-xs text-[var(--ink-subtle)] mt-0.5 truncate" title={v.diagnosis}>
                          {v.diagnosis}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-[var(--ink-muted)] whitespace-nowrap">
                      {v.practitioner || '—'}
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono text-xs text-[var(--ink-primary)] tabular-nums whitespace-nowrap">
                      {formatCurrencyTHB(v.feeAmount)} บ.
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      {v.status === 'cancelled' ? (
                        <span className={`text-xs font-medium ${VISIT_STATUS_LABELS.cancelled.textClass}`}>
                          {VISIT_STATUS_LABELS.cancelled.label}
                        </span>
                      ) : (
                        <select
                          aria-label={`เปลี่ยนสถานะของ ${v.patientName}`}
                          value={v.status}
                          onChange={(e) => onQuickStatusChange(v, e.target.value as VisitStatus)}
                          className={`text-xs font-medium bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg px-2 py-1 focus:outline-none focus:border-[var(--accent)] cursor-pointer ${VISIT_STATUS_LABELS[v.status].textClass}`}
                        >
                          <option value="waiting">รอรับบริการ</option>
                          <option value="in_progress">กำลังทำหัตถการ</option>
                          <option value="completed">เสร็จสิ้น</option>
                          <option value="cancelled">ยกเลิก</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onScheduleFollowUp(v)}
                          title="คัดลอกรายละเอียดผู้ป่วยเพื่อนัดครั้งถัดไป"
                          aria-label={`นัดครั้งถัดไปของ ${v.patientName || 'ผู้ป่วย'}`}
                          className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">นัดต่อ</span>
                        </button>
                        {v.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => onEditVisit(v)}
                            aria-label={`แก้ไขข้อมูล ${v.patientName}`}
                            className="p-1.5 text-[var(--ink-subtle)] hover:text-[var(--accent)] hover:bg-[var(--surface-subtle)] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={deletingId === v.id}
                          onClick={() => handleConfirmDelete(v)}
                          aria-label={`ลบข้อมูล ${v.patientName}`}
                          className="p-1.5 text-[var(--ink-subtle)] hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer disabled:opacity-40"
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
    </div>
  );
}
