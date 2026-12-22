import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import type { AppointmentRecord, VisitRecord } from '../types/clinic';
import { COVERAGE_OPTIONS, collectAllProcedureEntries } from '../types/clinic';
import {
  formatCurrencyTHB,
  formatThaiMonthYear,
  getCurrentMonthKey,
} from '../lib/dateUtils';
import {
  buildCrossTabMatrix,
  exportMonthlyReportToExcel,
  exportVisitsToCsv,
} from '../lib/exportUtils';
import { useTheme } from '../lib/theme';

interface MonthlyReportViewProps {
  visits: VisitRecord[];
  appointments: AppointmentRecord[];
  clinicName: string;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return getCurrentMonthKey();
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

const JAR_PALETTE = [
  '#7BD98B',
  '#B59EFF',
  '#7AC5FA',
  '#F9C74F',
  '#FFB599',
  '#F48FB1',
  '#80CBC4',
];

export function MonthlyReportView({
  visits,
  appointments,
  clinicName,
}: MonthlyReportViewProps) {
  const { theme } = useTheme();
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedJarCode, setSelectedJarCode] = useState<string | null>(null);

  const monthVisits = useMemo(
    () => visits.filter((v) => v.visitDate.startsWith(selectedMonth)),
    [visits, selectedMonth],
  );

  const activeVisits = useMemo(
    () => monthVisits.filter((v) => v.status !== 'cancelled'),
    [monthVisits],
  );

  const monthAppointments = useMemo(
    () => appointments.filter((a) => a.appointmentDate.startsWith(selectedMonth)),
    [appointments, selectedMonth],
  );

  const uniquePatients = useMemo(
    () => new Set(activeVisits.map((v) => v.hn.trim().toLowerCase())).size,
    [activeVisits],
  );

  const totalProcedures = useMemo(
    () => activeVisits.reduce((sum, v) => sum + v.procedures.length, 0),
    [activeVisits],
  );

  const totalRevenue = useMemo(
    () => activeVisits.reduce((sum, v) => sum + v.feeAmount, 0),
    [activeVisits],
  );

  const appointmentAttendanceRate = useMemo(() => {
    const resolved = monthAppointments.filter(
      (a) => a.status === 'arrived' || a.status === 'missed',
    );
    if (resolved.length === 0) return null;
    const arrived = resolved.filter((a) => a.status === 'arrived').length;
    return Math.round((arrived / resolved.length) * 100);
  }, [monthAppointments]);

  const allProcedures = useMemo(
    () => collectAllProcedureEntries(activeVisits),
    [activeVisits],
  );

  const procedureStats = useMemo(() => {
    return allProcedures.map((proc) => {
      const count = activeVisits.filter((v) => v.procedures.includes(proc.code)).length;
      const pct = totalProcedures > 0 ? Math.round((count / totalProcedures) * 1000) / 10 : 0;
      return {
        code: proc.code,
        hisCode: proc.hisCode,
        name: proc.shortLabel,
        fullName: proc.label,
        count,
        pct,
      };
    }).sort((a, b) => b.count - a.count);
  }, [allProcedures, activeVisits, totalProcedures]);

  const coverageStats = useMemo(() => {
    return COVERAGE_OPTIONS.map((cov) => {
      const matching = activeVisits.filter((v) => v.coverageType === cov.code);
      const count = matching.length;
      const pct = activeVisits.length > 0 ? Math.round((count / activeVisits.length) * 1000) / 10 : 0;
      const fee = matching.reduce((sum, v) => sum + v.feeAmount, 0);
      return {
        code: cov.code,
        name: cov.shortLabel,
        fullName: cov.label,
        count,
        pct,
        fee,
      };
    });
  }, [activeVisits]);

  const dailyTrendData = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = year && month ? new Date(year, month, 0).getDate() : 30;
    const counts = new Map<string, number>();
    for (const v of activeVisits) {
      counts.set(v.visitDate, (counts.get(v.visitDate) ?? 0) + 1);
    }
    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      const iso = `${selectedMonth}-${day}`;
      return {
        day: `${i + 1}`,
        visits: counts.get(iso) ?? 0,
      };
    });
  }, [selectedMonth, activeVisits]);

  const crossTab = useMemo(() => buildCrossTabMatrix(activeVisits), [activeVisits]);

  const coverageTotals = useMemo(() => {
    return COVERAGE_OPTIONS.map((cov) =>
      allProcedures.reduce((sum, proc) => sum + (crossTab[proc.code]?.[cov.code] ?? 0), 0),
    );
  }, [allProcedures, crossTab]);

  return (
    <div className="space-y-6 print-full">
      {/* Header & Month Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--ink-primary)] tracking-[-0.025em]">
            รายงานสรุปสถิติบริการประจำเดือน
          </h1>
          <p className="text-sm text-[var(--ink-muted)] mt-0.5">
            {clinicName} · ประจำเดือน {formatThaiMonthYear(selectedMonth)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="inline-flex items-center bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
              aria-label="เดือนก่อนหน้า"
              className="px-2.5 py-2 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-transparent text-[var(--ink-primary)] border-x border-[var(--border-hairline)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
              aria-label="เดือนถัดไป"
              className="px-2.5 py-2 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => exportMonthlyReportToExcel(selectedMonth, clinicName, monthVisits)}
            className="bento-pill-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            ส่งออก Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={() =>
              exportVisitsToCsv(`รายงานผู้รับบริการ_${selectedMonth}.csv`, monthVisits)
            }
            className="tactile-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--accent)]" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="tactile-press inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            พิมพ์รายงาน
          </button>
        </div>
      </div>

      {/* 4 Color-Blocked Soft-Pop Pastel Bento KPI Cards */}
      <div className="motion-stagger-1 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bento-tile bg-[var(--bento-cloud)] text-[var(--bento-ink)] p-5">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">จำนวนครั้ง · ผู้ป่วยไม่ซ้ำ</p>
          <p className="font-display text-3xl font-extrabold tracking-tight tabular-nums mt-2">
            {activeVisits.length}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">
              ครั้ง ({uniquePatients} HN)
            </span>
          </p>
        </div>
        <div className="bento-tile bg-[var(--bento-lavender)] text-[var(--bento-ink)] p-5">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">จำนวนหัตถการรวม</p>
          <p className="font-display text-3xl font-extrabold tracking-tight tabular-nums mt-2">
            {totalProcedures}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">หัตถการ</span>
          </p>
        </div>
        <div className="bento-tile bg-[var(--bento-amber)] text-[var(--bento-ink)] p-5">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">มูลค่าบริการรวม</p>
          <p className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight tabular-nums mt-2 truncate">
            {formatCurrencyTHB(totalRevenue)}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">บ.</span>
          </p>
        </div>
        <div className="bento-tile bg-[var(--bento-mint)] text-[var(--bento-ink)] p-5">
          <p className="text-xs font-semibold text-[var(--bento-muted)]">นัดหมาย · มาตามนัด</p>
          <p className="font-display text-3xl font-extrabold tracking-tight tabular-nums mt-2">
            {monthAppointments.length}{' '}
            <span className="text-xs font-semibold tracking-normal text-[var(--bento-muted)]">
              นัด{appointmentAttendanceRate !== null ? ` (${appointmentAttendanceRate}%)` : ''}
            </span>
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 motion-stagger-2">
        {/* Procedures Bar Chart */}
        <div className="lg:col-span-7 surface-card rounded-[26px] p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                สถิติหัตถการแพทย์แผนไทยแยกตามประเภท
              </h2>
              <p className="text-xs text-[var(--ink-subtle)] mt-0.5">
                จำนวนครั้งที่ให้บริการแต่ละหัตถการในเดือน {formatThaiMonthYear(selectedMonth)}
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={procedureStats}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={theme.borderHairline} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: theme.inkSubtle }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 12, fill: theme.inkPrimary }}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${value} ครั้ง`, 'จำนวนให้บริการ']}
                  contentStyle={{
                    borderRadius: 12,
                    borderColor: theme.borderHairline,
                    backgroundColor: theme.surfaceCard,
                    color: theme.inkPrimary,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" fill={theme.accent} radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Coverage Breakdown + Clinic Jar Bubble Summary */}
        <div className="lg:col-span-5 surface-card rounded-[26px] p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              สถิติผู้รับบริการแยกตามประเภทสิทธิการรักษา
            </h2>
            <p className="text-xs text-[var(--ink-subtle)] mt-0.5 mb-5">
              สัดส่วนการใช้สิทธิและมูลค่าบริการในเดือนนี้
            </p>

            <div className="space-y-3.5">
              {coverageStats.map((item) => (
                <div key={item.code}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[var(--ink-primary)]">{item.name}</span>
                    <span className="font-mono tabular-nums text-[var(--ink-muted)]">
                      {item.count} ครั้ง ({item.pct}%) · {formatCurrencyTHB(item.fee)} บ.
                    </span>
                  </div>
                  <div className="h-2 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tactile Clinic Jar Bubble Breakdown (inspired by MY JAR) */}
          {procedureStats.some((p) => p.count > 0) && (
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-extrabold text-[var(--ink-primary)]">
                  โหลสัดส่วนหัตถการเดือนนี้
                </p>
                {selectedJarCode && (
                  <button
                    type="button"
                    onClick={() => setSelectedJarCode(null)}
                    className="text-[11px] font-bold text-[var(--accent)] cursor-pointer"
                  >
                    แสดงทั้งหมด
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {procedureStats
                  .filter((p) => p.count > 0)
                  .slice(0, 6)
                  .map((proc, idx) => {
                    const color = JAR_PALETTE[idx % JAR_PALETTE.length];
                    const active = selectedJarCode === proc.code;
                    return (
                      <button
                        key={proc.code}
                        type="button"
                        onClick={() => setSelectedJarCode(active ? null : proc.code)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)]'
                            : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:opacity-85'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span>{proc.name}</span>
                        <span className="tabular-nums opacity-75">{proc.count}</span>
                      </button>
                    );
                  })}
              </div>

              <div className="flex flex-wrap items-end justify-center gap-1.5 pt-1 min-h-[60px]">
                {procedureStats
                  .filter((p) => p.count > 0)
                  .slice(0, 6)
                  .flatMap((proc, idx) => {
                    const color = JAR_PALETTE[idx % JAR_PALETTE.length];
                    const dots = Math.max(1, Math.min(6, Math.round((proc.pct / 100) * 18)));
                    return Array.from({ length: dots }, (_, dIdx) => ({
                      key: `${proc.code}-${dIdx}`,
                      code: proc.code,
                      color,
                      size: 22 + ((idx * 5 + dIdx * 7) % 12),
                    }));
                  })
                  .map((bubble) => {
                    const dimmed = selectedJarCode !== null && selectedJarCode !== bubble.code;
                    return (
                      <span
                        key={bubble.key}
                        className="rounded-full transition-all duration-300 shadow-xs"
                        style={{
                          width: `${bubble.size}px`,
                          height: `${bubble.size}px`,
                          backgroundColor: bubble.color,
                          opacity: dimmed ? 0.2 : 1,
                          transform: dimmed ? 'scale(0.82)' : 'scale(1)',
                        }}
                      />
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Trend Chart */}
      <div className="surface-card motion-stagger-3 rounded-[26px] p-6">
        <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
          แนวโน้มจำนวนผู้มารับบริการรายวัน ({formatThaiMonthYear(selectedMonth)})
        </h2>
        <p className="text-xs text-[var(--ink-subtle)] mt-0.5 mb-4">
          จำนวนผู้รับบริการในแต่ละวันของเดือน (วันที่ 1 – {dailyTrendData.length})
        </p>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyTrendData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={theme.borderHairline} vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: theme.inkSubtle }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: theme.inkSubtle }} width={32} />
              <Tooltip
                labelFormatter={(label) => `วันที่ ${label} ${formatThaiMonthYear(selectedMonth)}`}
                formatter={(value: unknown) => [`${value} ราย`, 'ผู้รับบริการ']}
                contentStyle={{
                  borderRadius: 12,
                  borderColor: theme.borderHairline,
                  backgroundColor: theme.surfaceCard,
                  color: theme.inkPrimary,
                  fontSize: 12,
                }}
              />
              <Area
                type="monotone"
                dataKey="visits"
                stroke={theme.accent}
                strokeWidth={2}
                fill={theme.accent}
                fillOpacity={theme.isDark ? 0.28 : 0.2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Official Cross-Tab Matrix Table: Procedure x Coverage */}
      <div className="surface-card motion-stagger-3 rounded-[26px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            ตารางสรุปสถิติหัตถการแพทย์แผนไทย แยกตามประเภทสิทธิการรักษา
          </h2>
          <p className="text-xs text-[var(--ink-subtle)] mt-0.5">
            ใช้สำหรับสรุปรายงานประจำเดือนส่งกลุ่มงานหรือหน่วยงานสาธารณสุข
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] font-medium">
                <th className="py-3 px-4">ประเภทหัตถการ</th>
                <th className="py-3 px-3 font-mono whitespace-nowrap">รหัส</th>
                {COVERAGE_OPTIONS.map((cov) => (
                  <th key={cov.code} className="py-3 px-3 text-right whitespace-nowrap">
                    {cov.shortLabel}
                  </th>
                ))}
                <th className="py-3 px-4 text-right whitespace-nowrap font-semibold text-[var(--ink-primary)]">
                  รวม (ครั้ง)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {allProcedures.map((proc) => {
                const rowSum = COVERAGE_OPTIONS.reduce(
                  (sum, cov) => sum + (crossTab[proc.code]?.[cov.code] ?? 0),
                  0,
                );
                return (
                  <tr key={proc.code} className="hover:bg-[var(--surface-subtle)]/75">
                    <td className="py-3 px-4 font-medium text-[var(--ink-primary)]">{proc.label}</td>
                    <td className="py-3 px-3 font-mono text-[var(--ink-subtle)] tabular-nums">
                      {proc.hisCode}
                    </td>
                    {COVERAGE_OPTIONS.map((cov) => {
                      const val = crossTab[proc.code]?.[cov.code] ?? 0;
                      return (
                        <td
                          key={cov.code}
                          className={`py-3 px-3 text-right font-mono tabular-nums ${
                            val > 0 ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-subtle)] opacity-45'
                          }`}
                        >
                          {val}
                        </td>
                      );
                    })}
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[var(--accent)]">
                      {rowSum}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] font-semibold text-[var(--ink-primary)]">
                <td className="py-3 px-4" colSpan={2}>
                  รวมหัตถการทุกประเภท
                </td>
                {coverageTotals.map((total, idx) => (
                  <td
                    key={COVERAGE_OPTIONS[idx].code}
                    className="py-3 px-3 text-right font-mono tabular-nums"
                  >
                    {total}
                  </td>
                ))}
                <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--accent-text)]">
                  {totalProcedures}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
