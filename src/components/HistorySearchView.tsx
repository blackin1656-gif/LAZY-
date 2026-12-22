import { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  RotateCcw,
  Search,
  User,
  X,
} from 'lucide-react';
import type {
  CoverageType,
  ProcedureCode,
  VisitRecord,
  VisitSource,
} from '../types/clinic';
import {
  COVERAGE_OPTIONS,
  SOURCE_LABELS,
  VISIT_STATUS_LABELS,
  collectAllProcedureEntries,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import {
  formatCurrencyTHB,
  formatThaiDate,
  getTodayISO,
  shiftDateISO,
} from '../lib/dateUtils';
import { exportVisitsToCsv } from '../lib/exportUtils';

interface HistorySearchViewProps {
  visits: VisitRecord[];
  loading: boolean;
  onSelectPatientHn: (hn: string) => void;
  onEditVisit: (visit: VisitRecord) => void;
  onScheduleFollowUp: (visit: VisitRecord) => void;
}

type SearchMode = 'all' | 'patient_name' | 'single_date';

export function HistorySearchView({
  visits,
  loading,
  onSelectPatientHn,
  onEditVisit,
  onScheduleFollowUp,
}: HistorySearchViewProps) {
  const [searchMode, setSearchMode] = useState<SearchMode>('all');
  const [queryText, setQueryText] = useState('');
  const [singleDate, setSingleDate] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [coverageFilter, setCoverageFilter] = useState<'all' | CoverageType>('all');
  const [procedureFilter, setProcedureFilter] = useState<'all' | ProcedureCode>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | VisitSource>('all');
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);

  const uniquePatientNames = useMemo(() => {
    const names = new Set<string>();
    for (const v of visits) {
      const trimmed = v.patientName.trim();
      if (trimmed) names.add(trimmed);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'th'));
  }, [visits]);

  const applyRangePreset = (daysBack: number | 'month' | 'all') => {
    const today = getTodayISO();
    if (daysBack === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (daysBack === 'month') {
      setDateFrom(`${today.slice(0, 7)}-01`);
      setDateTo(today);
    } else {
      setDateFrom(shiftDateISO(today, -daysBack));
      setDateTo(today);
    }
  };

  const resetFilters = () => {
    setQueryText('');
    setSingleDate('');
    setDateFrom('');
    setDateTo('');
    setCoverageFilter('all');
    setProcedureFilter('all');
    setSourceFilter('all');
    setSearchNotice(null);
  };

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return visits
      .filter((v) => {
        if (coverageFilter !== 'all' && v.coverageType !== coverageFilter) return false;
        if (procedureFilter !== 'all' && !v.procedures.includes(procedureFilter)) return false;
        if (sourceFilter !== 'all' && v.source !== sourceFilter) return false;

        if (searchMode === 'patient_name') {
          if (q && !v.patientName.toLowerCase().includes(q)) return false;
          return true;
        }

        if (searchMode === 'single_date') {
          if (singleDate && v.visitDate !== singleDate) return false;
          return true;
        }

        // searchMode === 'all'
        if (dateFrom && v.visitDate < dateFrom) return false;
        if (dateTo && v.visitDate > dateTo) return false;
        if (q) {
          const procText = v.procedures.map((p) => getProcedureLabel(p)).join(' ');
          const hay =
            `${v.hn} ${v.patientName} ${v.phone} ${v.diagnosis} ${v.practitioner} ${v.notes} ${procText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        `${b.visitDate} ${b.visitTime}`.localeCompare(`${a.visitDate} ${a.visitTime}`),
      );
  }, [
    visits,
    searchMode,
    queryText,
    singleDate,
    dateFrom,
    dateTo,
    coverageFilter,
    procedureFilter,
    sourceFilter,
  ]);

  const uniquePatientCount = useMemo(
    () =>
      new Set(
        results.map((r) =>
          r.hn.trim() ? r.hn.trim().toLowerCase() : `id:${r.id}`,
        ),
      ).size,
    [results],
  );

  const totalFee = useMemo(
    () => results.filter((r) => r.status !== 'cancelled').reduce((s, r) => s + r.feeAmount, 0),
    [results],
  );

  const handleSwitchSearchMode = (mode: SearchMode) => {
    setSearchMode(mode);
    setSearchNotice(null);
    if (mode === 'single_date' && !singleDate) {
      setSingleDate(getTodayISO());
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryText.trim();
    if (trimmed !== queryText) {
      setQueryText(trimmed);
    }

    const summary =
      searchMode === 'patient_name'
        ? trimmed
          ? `ค้นหาชื่อ "${trimmed}" พบ ${results.length} ครั้ง`
          : `แสดงรายชื่อทั้งหมด ${results.length} ครั้ง`
        : searchMode === 'single_date'
          ? singleDate
            ? `ค้นหาวันที่ ${formatThaiDate(singleDate)} พบ ${results.length} ครั้ง`
            : `แสดงประวัติทุกวันทั้งหมด ${results.length} ครั้ง`
          : `ค้นหาแล้ว พบ ${results.length} ครั้ง (${uniquePatientCount} ราย HN)`;

    setSearchNotice(summary);
    resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--ink-primary)] tracking-[-0.025em]">
            ค้นหาประวัติผู้มารับบริการย้อนหลัง
          </h1>
          <p className="text-sm text-[var(--ink-muted)] mt-0.5">
            เลือกค้นหาเฉพาะชื่อผู้ป่วย เฉพาะวันที่ หรือค้นหาแบบละเอียด คลิกชื่อผู้ป่วยเพื่อดูไทม์ไลน์ประวัติทั้งหมด
          </p>
        </div>

        {results.length > 0 && (
          <button
            type="button"
            onClick={() => exportVisitsToCsv(`ค้นหาประวัติย้อนหลัง_${getTodayISO()}.csv`, results)}
            className="tactile-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--accent)]" />
            ส่งออกผลค้นหา CSV ({results.length})
          </button>
        )}
      </div>

      {/* Multi-field Search Panel */}
      <div className="surface-card rounded-[26px] p-5 sm:p-6">
        <form onSubmit={handleSearchSubmit} className="space-y-4">
          {/* Search Mode Selector Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="รูปแบบการค้นหาประวัติ"
              className="inline-flex items-center gap-1 p-1 bg-[var(--bento-cloud)] rounded-full overflow-x-auto max-w-full"
            >
              {(
                [
                  { key: 'all', label: 'ค้นหาทั้งหมด', icon: Search },
                  { key: 'patient_name', label: 'เฉพาะชื่อผู้ป่วย', icon: User },
                  { key: 'single_date', label: 'เฉพาะวันที่', icon: Calendar },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = searchMode === mode.key;
                return (
                  <button
                    key={mode.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSwitchSearchMode(mode.key)}
                    className={`tactile-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {mode.label}
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-[var(--ink-subtle)]">
              {searchMode === 'patient_name'
                ? 'ค้นหาตรงเฉพาะคอลัมน์ชื่อ-นามสกุลผู้ป่วยจากทุกวัน'
                : searchMode === 'single_date'
                  ? 'เลือกดูรายชื่อผู้มารับบริการเฉพาะวันที่ต้องการ'
                  : 'ค้นหาได้ทั้งชื่อ, HN, เบอร์โทร, อาการ และช่วงวันที่'}
            </span>
          </div>

          {/* Mode-specific Primary Search Input + Explicit Search Button */}
          {searchMode === 'patient_name' && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <User className="w-4 h-4 text-[var(--accent)] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  list="history-patient-names"
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    setSearchNotice(null);
                  }}
                  placeholder="พิมพ์เฉพาะชื่อหรือนามสกุลผู้ป่วย เช่น สมชาย, สุนิสา..."
                  aria-label="ค้นหาเฉพาะชื่อผู้ป่วย"
                  className="w-full pl-10 pr-10 py-3 text-sm bg-[var(--bento-cloud)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueryText('');
                      setSearchNotice(null);
                    }}
                    aria-label="ล้างชื่อที่ค้นหา"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[var(--surface-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <datalist id="history-patient-names">
                  {uniquePatientNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
              <button
                type="submit"
                className="bento-pill-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                ค้นหา
              </button>
            </div>
          )}

          {searchMode === 'single_date' && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="inline-flex items-center bg-[var(--bento-cloud)] border border-[var(--border-hairline)] rounded-full overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setSingleDate(shiftDateISO(singleDate || getTodayISO(), -1));
                    setSearchNotice(null);
                  }}
                  aria-label="วันก่อนหน้า"
                  className="px-3 py-2.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  aria-label="เลือกวันที่ที่ต้องการค้นหา"
                  value={singleDate}
                  onChange={(e) => {
                    setSingleDate(e.target.value);
                    setSearchNotice(null);
                  }}
                  className="px-2 py-2 text-sm font-mono font-semibold bg-transparent text-[var(--ink-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSingleDate(shiftDateISO(singleDate || getTodayISO(), 1));
                    setSearchNotice(null);
                  }}
                  aria-label="วันถัดไป"
                  className="px-3 py-2.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                className="bento-pill-primary inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                ค้นหา
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSingleDate(getTodayISO());
                    setSearchNotice(null);
                  }}
                  className={`tactile-press px-3.5 py-2 text-xs font-semibold rounded-full cursor-pointer transition-colors ${
                    singleDate === getTodayISO()
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)]'
                      : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:bg-[var(--bento-lavender-soft)]'
                  }`}
                >
                  วันนี้
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSingleDate(shiftDateISO(getTodayISO(), -1));
                    setSearchNotice(null);
                  }}
                  className={`tactile-press px-3.5 py-2 text-xs font-semibold rounded-full cursor-pointer transition-colors ${
                    singleDate === shiftDateISO(getTodayISO(), -1)
                      ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)]'
                      : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:bg-[var(--bento-lavender-soft)]'
                  }`}
                >
                  เมื่อวาน
                </button>
                {singleDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setSingleDate('');
                      setSearchNotice(null);
                    }}
                    className="tactile-press px-3.5 py-2 text-xs font-semibold rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    ล้างวันที่
                  </button>
                )}
                {singleDate && (
                  <span className="text-xs font-semibold text-[var(--accent-text)] bg-[var(--bento-lavender-soft)] px-3 py-1.5 rounded-full">
                    วันที่ {formatThaiDate(singleDate)}
                  </span>
                )}
              </div>
            </div>
          )}

          {searchMode === 'all' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-5 relative">
                <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    setSearchNotice(null);
                  }}
                  placeholder="พิมพ์ชื่อ-นามสกุล, เลข HN, เบอร์โทร, อาการ/ICD-10 หรือชื่อแพทย์..."
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-[var(--bento-cloud)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueryText('');
                      setSearchNotice(null);
                    }}
                    aria-label="ล้างคำค้นหา"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[var(--surface-card)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="lg:col-span-2">
                <input
                  type="date"
                  aria-label="ตั้งแต่วันที่"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setSearchNotice(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[var(--bento-cloud)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="lg:col-span-2">
                <input
                  type="date"
                  aria-label="ถึงวันที่"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setSearchNotice(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[var(--bento-cloud)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-full focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="lg:col-span-3">
                <button
                  type="submit"
                  className="bento-pill-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold whitespace-nowrap cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  ค้นหาประวัติ
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <select
              value={procedureFilter}
              onChange={(e) => setProcedureFilter(e.target.value as 'all' | ProcedureCode)}
              className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] rounded-full bg-[var(--bento-cloud)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">หัตถการทุกประเภท</option>
              {collectAllProcedureEntries(visits).map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={coverageFilter}
              onChange={(e) => setCoverageFilter(e.target.value as 'all' | CoverageType)}
              className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] rounded-full bg-[var(--bento-cloud)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">ทุกประเภทสิทธิการรักษา</option>
              {COVERAGE_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | VisitSource)}
              className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] rounded-full bg-[var(--bento-cloud)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">ทุกแหล่งข้อมูล</option>
              <option value="manual">บันทึกตรง</option>
              <option value="his_import">ดึงจากระบบ HIS</option>
              <option value="appointment">จากตารางนัด</option>
            </select>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-full hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                ล้างตัวกรอง
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            {searchMode === 'all' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[var(--ink-subtle)] mr-1">ช่วงเวลาย้อนหลัง:</span>
                {(
                  [
                    { label: '7 วันล่าสุด', value: 7 },
                    { label: '30 วันล่าสุด', value: 30 },
                    { label: 'เดือนนี้', value: 'month' },
                    { label: 'ทั้งหมด', value: 'all' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      applyRangePreset(preset.value);
                      setSearchNotice(null);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--bento-cloud)] hover:bg-[var(--bento-lavender-soft)] rounded-full transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[var(--ink-subtle)]">
                {searchMode === 'patient_name'
                  ? queryText.trim()
                    ? `กำลังแสดงประวัติของชื่อที่มีคำว่า "${queryText.trim()}"`
                    : 'พิมพ์ชื่อผู้ป่วยแล้วกดปุ่มค้นหาเพื่อดูประวัติการรับบริการทุกวัน'
                  : singleDate
                    ? `กำลังแสดงประวัติเฉพาะวันที่ ${formatThaiDate(singleDate)}`
                    : 'เลือกวันที่ด้านบนแล้วกดปุ่มค้นหาเพื่อดูประวัติเฉพาะวันนั้น'}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[var(--ink-muted)] tabular-nums">
              {searchNotice && (
                <span className="px-3 py-1 rounded-full bg-[var(--bento-mint)] text-[var(--bento-ink)] font-bold">
                  {searchNotice}
                </span>
              )}
              <span>พบ {results.length} ครั้ง</span>
              <span aria-hidden="true">·</span>
              <span>ผู้ป่วย {uniquePatientCount} ราย (HN)</span>
              <span aria-hidden="true">·</span>
              <span>มูลค่ารวม {formatCurrencyTHB(totalFee)} บ.</span>
            </div>
          </div>
        </form>
      </div>

      {/* Results Table */}
      <div ref={resultsSectionRef} className="surface-card rounded-[26px] overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-[var(--surface-subtle)] rounded-md" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">ไม่พบประวัติการรักษาที่ตรงกับเงื่อนไข</p>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              ลองปรับช่วงวันที่หรือล้างตัวกรองเพื่อแสดงรายการย้อนหลังทั้งหมด
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink-subtle)]">
                  <th className="py-3 px-4 whitespace-nowrap">วันที่ / เวลา</th>
                  <th className="py-3 px-4 whitespace-nowrap">HN / ผู้ป่วย</th>
                  <th className="py-3 px-4 whitespace-nowrap">สิทธิการรักษา</th>
                  <th className="py-3 px-4">หัตถการ · วินิจฉัย</th>
                  <th className="py-3 px-4 whitespace-nowrap">แพทย์ · แหล่งข้อมูล</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">ค่าบริการ</th>
                  <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">แก้ไข</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {results.map((v) => (
                  <tr key={v.id} className="hover:bg-[var(--surface-subtle)]/75 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap tabular-nums">
                      <p className="text-xs font-medium text-[var(--ink-primary)]">{formatThaiDate(v.visitDate)}</p>
                      <p className="text-xs font-mono text-[var(--ink-subtle)] mt-0.5">{v.visitTime || '—'}</p>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => v.hn && onSelectPatientHn(v.hn)}
                        disabled={!v.hn}
                        className={`text-left group ${v.hn ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        <p className={`font-medium text-[var(--ink-primary)] ${v.hn ? 'group-hover:text-[var(--accent)] transition-colors' : ''}`}>
                          {v.patientName || 'ไม่ระบุชื่อ'}
                        </p>
                        <p className="text-xs font-mono text-[var(--ink-subtle)] mt-0.5">
                          {v.hn || '—'}
                          {v.phone ? ` · ${v.phone}` : ''}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-[var(--ink-primary)] whitespace-nowrap">
                      {getCoverageLabel(v.coverageType, true)}
                    </td>
                    <td className="py-3 px-4 align-top max-w-xs">
                      <p className="text-xs font-medium text-[var(--ink-primary)]">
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
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <p className="text-xs text-[var(--ink-primary)]">{v.practitioner || '—'}</p>
                      <p className="text-[11px] text-[var(--ink-subtle)] mt-0.5">{SOURCE_LABELS[v.source]}</p>
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono text-xs text-[var(--ink-primary)] tabular-nums whitespace-nowrap">
                      {formatCurrencyTHB(v.feeAmount)} บ.
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span className={`text-xs font-medium ${VISIT_STATUS_LABELS[v.status].textClass}`}>
                        {VISIT_STATUS_LABELS[v.status].label}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onScheduleFollowUp(v)}
                          title="คัดลอกรายละเอียดผู้ป่วยเพื่อนัดครั้งถัดไป"
                          aria-label={`นัดครั้งถัดไปของ ${v.patientName || 'ผู้ป่วย'}`}
                          className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-tint)] border border-[var(--accent-soft-border)] rounded-full transition-colors cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">นัดต่อ</span>
                        </button>
                        {v.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => onEditVisit(v)}
                            aria-label={`แก้ไขรายการของ ${v.patientName}`}
                            className="p-1.5 text-[var(--ink-subtle)] hover:text-[var(--accent)] hover:bg-[var(--surface-subtle)] rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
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
