import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  Check,
  Download,
  Info,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  collectPastFiscalYearsCE,
  countPurgeMatches,
  type FiscalYearCycle,
  type LocalClinicState,
  type RetentionPurgeMode,
  type RetentionPurgeOptions,
} from '../lib/localClinicStore';
import {
  formatThaiDate,
  getThaiFiscalYearCE,
  getThaiFiscalYearRange,
  getTodayISO,
  shiftYearsISO,
} from '../lib/dateUtils';
import { ConfirmDialog } from './ConfirmDialog';

interface DataRetentionModalProps {
  open: boolean;
  clinicState: LocalClinicState;
  realtimeSyncEnabled: boolean;
  initialMode?: RetentionPurgeMode;
  initialFiscalYearBE?: number;
  onDownloadBackup: () => void;
  onExecutePurge: (options: RetentionPurgeOptions) => void;
  onClose: () => void;
}

const MIN_FY_BE = 2500;
const MAX_FY_BE = 2700;

function clampFyBE(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_FY_BE, Math.max(MIN_FY_BE, Math.trunc(value)));
}

export function DataRetentionModal({
  open,
  clinicState,
  realtimeSyncEnabled,
  initialMode = 'specific_fiscal_year',
  initialFiscalYearBE,
  onDownloadBackup,
  onExecutePurge,
  onClose,
}: DataRetentionModalProps) {
  const todayISO = getTodayISO();
  const currentFyCE = getThaiFiscalYearCE(todayISO) ?? new Date().getFullYear();
  const currentFyRange = useMemo(() => getThaiFiscalYearRange(currentFyCE), [currentFyCE]);
  const defaultFyBE = currentFyRange.fyBE - 1;
  const threeYearsAgoISO = useMemo(() => shiftYearsISO(todayISO, -3), [todayISO]);

  const pastFiscalYearsCE = useMemo(
    () => collectPastFiscalYearsCE(clinicState, todayISO),
    [clinicState, todayISO],
  );

  const [mode, setMode] = useState<RetentionPurgeMode>(initialMode);
  const [fiscalYearBEInput, setFiscalYearBEInput] = useState<string>(() =>
    String(clampFyBE(initialFiscalYearBE ?? defaultFyBE, defaultFyBE)),
  );
  const [fiscalYearCycle, setFiscalYearCycle] = useState<FiscalYearCycle>('thai_gov');
  const [customStartDate, setCustomStartDate] = useState<string>(
    () => getThaiFiscalYearRange(currentFyCE - 1).startISO,
  );
  const [customEndDate, setCustomEndDate] = useState<string>(
    () => getThaiFiscalYearRange(currentFyCE - 1).endISO,
  );
  const [includeVisits, setIncludeVisits] = useState(true);
  const [includeAppointments, setIncludeAppointments] = useState(true);
  const [includeClosedDates, setIncludeClosedDates] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setConfirmOpen(false);
      setMode(initialMode);
      const nextFyBE = clampFyBE(initialFiscalYearBE ?? defaultFyBE, defaultFyBE);
      setFiscalYearBEInput(String(nextFyBE));
      const range = getThaiFiscalYearRange(nextFyBE - 543);
      setCustomStartDate(range.startISO);
      setCustomEndDate(range.endISO);
    }
  }, [open, initialMode, initialFiscalYearBE, defaultFyBE]);

  const parsedFyBE = useMemo(() => {
    const num = Number(fiscalYearBEInput.trim());
    if (!Number.isInteger(num) || num < MIN_FY_BE || num > MAX_FY_BE) {
      return null;
    }
    return num;
  }, [fiscalYearBEInput]);

  const effectiveFyCE = (parsedFyBE ?? defaultFyBE) - 543;
  const effectiveFyRange = useMemo(
    () => getThaiFiscalYearRange(effectiveFyCE),
    [effectiveFyCE],
  );

  const updateFiscalYearBE = (nextBE: number) => {
    const clamped = clampFyBE(nextBE, defaultFyBE);
    setFiscalYearBEInput(String(clamped));
    setMode('specific_fiscal_year');
    const range = getThaiFiscalYearRange(clamped - 543);
    setCustomStartDate(
      fiscalYearCycle === 'calendar' ? `${clamped - 543}-01-01` : range.startISO,
    );
    setCustomEndDate(
      fiscalYearCycle === 'calendar' ? `${clamped - 543}-12-31` : range.endISO,
    );
  };

  const currentOptions: RetentionPurgeOptions = useMemo(
    () => ({
      mode,
      specificFiscalYearCE: effectiveFyCE,
      fiscalYearCycle,
      customStartDate,
      customEndDate,
      includeVisits,
      includeAppointments,
      includeClosedDates,
    }),
    [
      mode,
      effectiveFyCE,
      fiscalYearCycle,
      customStartDate,
      customEndDate,
      includeVisits,
      includeAppointments,
      includeClosedDates,
    ],
  );

  const activeCounts = useMemo(
    () => countPurgeMatches(clinicState, currentOptions, todayISO),
    [clinicState, currentOptions, todayISO],
  );

  const presetCounts = useMemo(() => {
    const flags = { includeVisits, includeAppointments, includeClosedDates };
    return {
      olderThan3Years: countPurgeMatches(
        clinicState,
        { mode: 'older_than_3_years', ...flags },
        todayISO,
      ).total,
      pastFiscalYears: countPurgeMatches(
        clinicState,
        { mode: 'past_fiscal_years', ...flags },
        todayISO,
      ).total,
      specificFiscalYear:
        parsedFyBE === null
          ? 0
          : countPurgeMatches(
              clinicState,
              {
                mode: 'specific_fiscal_year',
                specificFiscalYearCE: effectiveFyCE,
                fiscalYearCycle,
                ...flags,
              },
              todayISO,
            ).total,
      customDateRange: countPurgeMatches(
        clinicState,
        {
          mode: 'custom_date_range',
          customStartDate,
          customEndDate,
          ...flags,
        },
        todayISO,
      ).total,
    };
  }, [
    clinicState,
    includeVisits,
    includeAppointments,
    includeClosedDates,
    parsedFyBE,
    effectiveFyCE,
    fiscalYearCycle,
    customStartDate,
    customEndDate,
    todayISO,
  ]);

  const quickFiscalYearChips = useMemo(() => {
    const flags = { includeVisits, includeAppointments, includeClosedDates };
    const candidateCE = Array.from(new Set([currentFyCE, ...pastFiscalYearsCE]))
      .sort((a, b) => b - a)
      .slice(0, 6);
    return candidateCE.map((fyCE) => {
      const fyBE = fyCE + 543;
      const counts = countPurgeMatches(
        clinicState,
        {
          mode: 'specific_fiscal_year',
          specificFiscalYearCE: fyCE,
          fiscalYearCycle,
          ...flags,
        },
        todayISO,
      );
      return {
        fyCE,
        fyBE,
        isCurrent: fyCE === currentFyCE,
        total: counts.total,
      };
    });
  }, [
    clinicState,
    currentFyCE,
    pastFiscalYearsCE,
    fiscalYearCycle,
    includeVisits,
    includeAppointments,
    includeClosedDates,
    todayISO,
  ]);

  const categoryPreviewCounts = useMemo(
    () =>
      countPurgeMatches(
        clinicState,
        {
          mode,
          specificFiscalYearCE: effectiveFyCE,
          fiscalYearCycle,
          customStartDate,
          customEndDate,
          includeVisits: true,
          includeAppointments: true,
          includeClosedDates: true,
        },
        todayISO,
      ),
    [
      clinicState,
      mode,
      effectiveFyCE,
      fiscalYearCycle,
      customStartDate,
      customEndDate,
      todayISO,
    ],
  );

  if (!open) return null;

  const isFiscalYearInputInvalid = mode === 'specific_fiscal_year' && parsedFyBE === null;
  const isCustomRangeInvalid =
    mode === 'custom_date_range' &&
    (!customStartDate || !customEndDate || customStartDate > customEndDate);
  const nothingSelected = !includeVisits && !includeAppointments && !includeClosedDates;
  const canDelete =
    !nothingSelected &&
    !isFiscalYearInputInvalid &&
    !isCustomRangeInvalid &&
    activeCounts.total > 0;

  const breakdownParts: string[] = [];
  if (includeVisits) breakdownParts.push(`ทะเบียนผู้รับบริการ ${activeCounts.visits} รายการ`);
  if (includeAppointments) breakdownParts.push(`ตารางนัดหมาย ${activeCounts.appointments} รายการ`);
  if (includeClosedDates) breakdownParts.push(`วันปิดรับนัด ${activeCounts.closedDates} วัน`);

  const activeSpecificRangeLabel =
    fiscalYearCycle === 'calendar'
      ? `1 ม.ค. ${effectiveFyRange.fyBE} – 31 ธ.ค. ${effectiveFyRange.fyBE}`
      : effectiveFyRange.rangeLabelThai;

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 motion-backdrop-enter"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="data-retention-title"
          className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-[26px] w-full max-w-xl overflow-hidden shadow-2xl motion-modal-enter max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[var(--bento-rose)] text-[#881337] dark:text-[#FFE4E6] flex items-center justify-center shrink-0 shadow-xs">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="data-retention-title"
                  className="font-display text-base font-extrabold text-[var(--ink-primary)] truncate"
                >
                  ลบข้อมูลปีงบประมาณเก่า / 3 ปีย้อนหลัง
                </h2>
                <p className="text-xs text-[var(--ink-subtle)] truncate">
                  ปีงบประมาณปัจจุบัน: พ.ศ. {currentFyRange.fyBE} ({currentFyRange.rangeLabelThai})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่าง"
              className="w-9 h-9 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-6 space-y-5 overflow-y-auto">
            {/* Step 1: Choose Retention Rule */}
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-[var(--ink-primary)]">
                1. กำหนดปีงบประมาณหรือช่วงเวลาที่ต้องการลบ
              </p>

              {/* Option A: Custom / Specific Thai Fiscal Year (User Editable) */}
              <div
                className={`rounded-2xl border p-3.5 transition-colors ${
                  mode === 'specific_fiscal_year' || mode === 'custom_date_range'
                    ? 'border-[var(--accent)] bg-[var(--bento-lavender-soft)]/70'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setMode('specific_fiscal_year')}
                  className="w-full text-left flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        mode === 'specific_fiscal_year' || mode === 'custom_date_range'
                          ? 'border-[var(--accent)] bg-[var(--accent)]'
                          : 'border-[var(--ink-subtle)]'
                      }`}
                    >
                      {(mode === 'specific_fiscal_year' || mode === 'custom_date_range') && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)]">
                        กำหนดปีงบประมาณที่ต้องการลบ (พ.ศ.)
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        พิมพ์หรือกดเลือกปี พ.ศ. ที่ต้องการได้อิสระ พร้อมปรับรอบปีงบประมาณหรือช่วงวันที่ได้
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                      (mode === 'custom_date_range'
                        ? presetCounts.customDateRange
                        : presetCounts.specificFiscalYear) > 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                        : 'bg-[var(--surface-card)] text-[var(--ink-subtle)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    {mode === 'custom_date_range'
                      ? presetCounts.customDateRange
                      : presetCounts.specificFiscalYear}{' '}
                    รายการ
                  </span>
                </button>

                <div className="mt-3 pl-6 space-y-3">
                  {/* Cycle / Mode Tabs */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('specific_fiscal_year');
                        setFiscalYearCycle('thai_gov');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                        mode === 'specific_fiscal_year' && fiscalYearCycle === 'thai_gov'
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:border-[var(--accent)]'
                      }`}
                    >
                      ปีงบประมาณ (1 ต.ค. – 30 ก.ย.)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('specific_fiscal_year');
                        setFiscalYearCycle('calendar');
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                        mode === 'specific_fiscal_year' && fiscalYearCycle === 'calendar'
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:border-[var(--accent)]'
                      }`}
                    >
                      ปีปฏิทิน (1 ม.ค. – 31 ธ.ค.)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('custom_date_range')}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                        mode === 'custom_date_range'
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:border-[var(--accent)]'
                      }`}
                    >
                      กำหนดช่วงวันที่เอง
                    </button>
                  </div>

                  {mode !== 'custom_date_range' ? (
                    <>
                      {/* Year BE Input + Stepper */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-xl bg-[var(--surface-card)] border border-[var(--border-hairline)] overflow-hidden">
                          <button
                            type="button"
                            aria-label="ลดปีงบประมาณ 1 ปี"
                            onClick={() =>
                              updateFiscalYearBE((parsedFyBE ?? defaultFyBE) - 1)
                            }
                            className="w-8 h-9 flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="pl-2 text-xs font-semibold text-[var(--ink-subtle)] select-none">
                            พ.ศ.
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={MIN_FY_BE}
                            max={MAX_FY_BE}
                            step={1}
                            value={fiscalYearBEInput}
                            onFocus={() => setMode('specific_fiscal_year')}
                            onChange={(e) => {
                              setMode('specific_fiscal_year');
                              setFiscalYearBEInput(e.target.value);
                            }}
                            aria-label="ระบุปีงบประมาณ พ.ศ."
                            className="w-20 h-9 px-1.5 text-center text-sm font-extrabold text-[var(--ink-primary)] bg-transparent focus:outline-none tabular-nums"
                          />
                          <button
                            type="button"
                            aria-label="เพิ่มปีงบประมาณ 1 ปี"
                            onClick={() =>
                              updateFiscalYearBE((parsedFyBE ?? defaultFyBE) + 1)
                            }
                            className="w-8 h-9 flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                          {parsedFyBE !== null
                            ? `ช่วงวันที่ ${activeSpecificRangeLabel}`
                            : `กรุณาระบุปี พ.ศ. (${MIN_FY_BE}–${MAX_FY_BE})`}
                        </span>
                      </div>

                      {/* Quick-Pick Year Chips */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {quickFiscalYearChips.map((chip) => {
                          const selected =
                            mode === 'specific_fiscal_year' && parsedFyBE === chip.fyBE;
                          return (
                            <button
                              key={chip.fyCE}
                              type="button"
                              onClick={() => updateFiscalYearBE(chip.fyBE)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer tabular-nums ${
                                selected
                                  ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] border-transparent'
                                  : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border-[var(--border-hairline)] hover:border-[var(--accent)]'
                              }`}
                            >
                              พ.ศ. {chip.fyBE}
                              {chip.isCurrent ? ' (ปีนี้)' : ''} · {chip.total}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="retention-custom-start"
                          className="block text-[11px] font-semibold text-[var(--ink-muted)] mb-1"
                        >
                          ตั้งแต่วันที่
                        </label>
                        <input
                          id="retention-custom-start"
                          type="date"
                          value={customStartDate}
                          onChange={(e) => {
                            setMode('custom_date_range');
                            setCustomStartDate(e.target.value);
                          }}
                          className="w-full px-3 py-2 text-xs font-semibold bg-[var(--surface-card)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="retention-custom-end"
                          className="block text-[11px] font-semibold text-[var(--ink-muted)] mb-1"
                        >
                          ถึงวันที่
                        </label>
                        <input
                          id="retention-custom-end"
                          type="date"
                          value={customEndDate}
                          onChange={(e) => {
                            setMode('custom_date_range');
                            setCustomEndDate(e.target.value);
                          }}
                          className="w-full px-3 py-2 text-xs font-semibold bg-[var(--surface-card)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Option B: Older than 3 years */}
              <button
                type="button"
                onClick={() => setMode('older_than_3_years')}
                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  mode === 'older_than_3_years'
                    ? 'border-[var(--accent)] bg-[var(--bento-lavender-soft)]/70'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]/50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        mode === 'older_than_3_years'
                          ? 'border-[var(--accent)] bg-[var(--accent)]'
                          : 'border-[var(--ink-subtle)]'
                      }`}
                    >
                      {mode === 'older_than_3_years' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)]">
                        ลบข้อมูลเก่ากว่า 3 ปีย้อนหลัง
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        ลบรายการที่มีวันที่ก่อน {formatThaiDate(threeYearsAgoISO)} เพื่อเก็บข้อมูลไว้เฉพาะ 3 ปีล่าสุด
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                      presetCounts.olderThan3Years > 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                        : 'bg-[var(--surface-card)] text-[var(--ink-subtle)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    {presetCounts.olderThan3Years} รายการ
                  </span>
                </div>
              </button>

              {/* Option C: All past Thai fiscal years */}
              <button
                type="button"
                onClick={() => setMode('past_fiscal_years')}
                className={`w-full text-left rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                  mode === 'past_fiscal_years'
                    ? 'border-[var(--accent)] bg-[var(--bento-lavender-soft)]/70'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--accent)]/50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        mode === 'past_fiscal_years'
                          ? 'border-[var(--accent)] bg-[var(--accent)]'
                          : 'border-[var(--ink-subtle)]'
                      }`}
                    >
                      {mode === 'past_fiscal_years' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)]">
                        ลบข้อมูลปีงบประมาณที่ผ่านมาทั้งหมด
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                        ลบปีงบประมาณ พ.ศ. {currentFyRange.fyBE - 1} และก่อนหน้า (ก่อน 1 ต.ค. {currentFyRange.fyBE - 1}) เก็บเฉพาะปีงบประมาณปัจจุบัน
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                      presetCounts.pastFiscalYears > 0
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200'
                        : 'bg-[var(--surface-card)] text-[var(--ink-subtle)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    {presetCounts.pastFiscalYears} รายการ
                  </span>
                </div>
              </button>
            </div>

            {/* Step 2: Select Categories */}
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-[var(--ink-primary)]">
                2. เลือกประเภทข้อมูลที่จะลบ
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    key: 'visits',
                    label: 'ทะเบียนผู้รับบริการ',
                    count: categoryPreviewCounts.visits,
                    checked: includeVisits,
                    toggle: () => setIncludeVisits((v) => !v),
                  },
                  {
                    key: 'appointments',
                    label: 'ตารางนัดหมาย',
                    count: categoryPreviewCounts.appointments,
                    checked: includeAppointments,
                    toggle: () => setIncludeAppointments((v) => !v),
                  },
                  {
                    key: 'closedDates',
                    label: 'วันปิดรับนัด',
                    count: categoryPreviewCounts.closedDates,
                    checked: includeClosedDates,
                    toggle: () => setIncludeClosedDates((v) => !v),
                  },
                ].map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={cat.toggle}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      cat.checked
                        ? 'border-[var(--accent)] bg-[var(--surface-card)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] opacity-70'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-md flex items-center justify-center border shrink-0 ${
                          cat.checked
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                            : 'border-[var(--ink-subtle)] bg-transparent'
                        }`}
                      >
                        {cat.checked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {cat.label}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-[var(--ink-muted)] tabular-nums shrink-0">
                      {cat.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Impact Summary */}
            <div
              className={`rounded-2xl border p-4 space-y-2.5 ${
                canDelete
                  ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {canDelete ? (
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <Archive className="w-4 h-4 text-[var(--ink-subtle)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                      {isFiscalYearInputInvalid
                        ? `กรุณาระบุปีงบประมาณ พ.ศ. ระหว่าง ${MIN_FY_BE} – ${MAX_FY_BE}`
                        : isCustomRangeInvalid
                          ? 'ช่วงวันที่ไม่ถูกต้อง กรุณาตรวจสอบวันเริ่มต้นและวันสิ้นสุด'
                          : nothingSelected
                            ? 'กรุณาเลือกประเภทข้อมูลอย่างน้อย 1 รายการ'
                            : canDelete
                              ? `พบข้อมูลที่ตรงเงื่อนไข ${activeCounts.total} รายการ`
                              : 'ไม่พบข้อมูลเก่าที่ตรงตามเงื่อนไขนี้'}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed mt-0.5">
                      {activeCounts.summaryLabel} · {activeCounts.rangeDescription}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-xl bg-[var(--surface-card)] border border-[var(--border-hairline)] px-3 py-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)]">จะลบออก</span>
                  <span
                    className={`font-display text-sm font-extrabold tabular-nums ${
                      canDelete
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-[var(--ink-subtle)]'
                    }`}
                  >
                    {canDelete ? activeCounts.total : 0} รายการ
                  </span>
                </div>
                <div className="rounded-xl bg-[var(--surface-card)] border border-[var(--border-hairline)] px-3 py-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)]">คงเหลือในระบบ</span>
                  <span className="font-display text-sm font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {canDelete
                      ? activeCounts.remainingTotal
                      : clinicState.visits.length +
                        clinicState.appointments.length +
                        clinicState.closedDates.length}{' '}
                    รายการ
                  </span>
                </div>
              </div>

              {realtimeSyncEnabled && (
                <div className="flex items-start gap-1.5 text-[11px] text-[var(--ink-muted)] pt-0.5">
                  <Info className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <span>
                    ขณะนี้เปิดซิงค์ Google Sheets อัตโนมัติอยู่ — หลังลบข้อมูล ระบบจะอัปเดตไปยังไฟล์ Google Sheet ที่เชื่อมต่อด้วย
                  </span>
                </div>
              )}
            </div>

            {/* Recommended Pre-Delete Backup Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--bento-cloud)] border border-[var(--border-hairline)] px-4 py-3">
              <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                แนะนำให้ดาวน์โหลดไฟล์สำรองเก็บไว้ก่อนลบ เพื่อเก็บเป็นหลักฐานประจำปีงบประมาณ
              </p>
              <button
                type="button"
                onClick={onDownloadBackup}
                className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                สำรองไฟล์ JSON ก่อนลบ
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-end gap-2 shrink-0 bg-[var(--surface-card)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-semibold text-[var(--ink-muted)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-full hover:text-[var(--ink-primary)] cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="button"
              disabled={!canDelete}
              onClick={() => setConfirmOpen(true)}
              className="tactile-press inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-full disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {canDelete
                  ? `ลบข้อมูลที่เลือก (${activeCounts.total} รายการ)`
                  : 'ไม่มีข้อมูลให้ลบ'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`ยืนยันลบ${activeCounts.summaryLabel}?`}
        description={`ระบบจะลบข้อมูลรวม ${activeCounts.total} รายการ (${breakdownParts.join(', ')}) โดยจะยังคงเหลือข้อมูลในระบบอีก ${activeCounts.remainingTotal} รายการ หากกดลบผิดสามารถกด "เลิกทำ" ที่แถบแจ้งเตือนเพื่อกู้คืนได้ทันที`}
        confirmLabel={`ยืนยันลบ ${activeCounts.total} รายการ`}
        tone="danger"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          onExecutePurge(currentOptions);
        }}
      />
    </>
  );
}
