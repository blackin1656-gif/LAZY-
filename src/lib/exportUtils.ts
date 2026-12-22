import * as XLSX from 'xlsx';
import type { CoverageType, ProcedureCode, VisitRecord } from '../types/clinic';
import {
  COVERAGE_OPTIONS,
  SOURCE_LABELS,
  VISIT_STATUS_LABELS,
  collectAllProcedureEntries,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import { formatThaiDate, formatThaiMonthYear } from './dateUtils';
import { buildSampleGeneralOpdObjects } from './hisParser';

export function exportMonthlyReportToExcel(
  monthKey: string,
  clinicName: string,
  monthVisits: VisitRecord[],
): void {
  const activeVisits = monthVisits.filter((v) => v.status !== 'cancelled');
  const uniquePatients = new Set(activeVisits.map((v) => v.hn.trim().toLowerCase())).size;
  const totalProcedures = activeVisits.reduce((sum, v) => sum + v.procedures.length, 0);
  const totalRevenue = activeVisits.reduce((sum, v) => sum + v.feeAmount, 0);

  const wb = XLSX.utils.book_new();

  // Sheet 1: Overview + Cross-tab (Procedure x Coverage)
  const crossTabHeader = [
    'ประเภทหัตถการ',
    'รหัสหัตถการ',
    ...COVERAGE_OPTIONS.map((c) => c.shortLabel),
    'รวม (ครั้ง)',
  ];

  const allProcedures = collectAllProcedureEntries(activeVisits);

  const crossTabRows = allProcedures.map((proc) => {
    const countsByCoverage = COVERAGE_OPTIONS.map((cov) => {
      return activeVisits.filter(
        (v) => v.coverageType === cov.code && v.procedures.includes(proc.code),
      ).length;
    });
    const rowSum = countsByCoverage.reduce((a, b) => a + b, 0);
    return [proc.label, proc.hisCode, ...countsByCoverage, rowSum];
  });

  const summaryAoA: (string | number)[][] = [
    [`รายงานสรุปสถิติบริการแพทย์แผนไทย ประจำเดือน ${formatThaiMonthYear(monthKey)}`],
    [`หน่วยงาน: ${clinicName}`],
    [],
    ['ตัวชี้วัดหลัก', 'จำนวน'],
    ['จำนวนครั้งที่มารับบริการทั้งหมด (ครั้ง)', activeVisits.length],
    ['จำนวนผู้ป่วยไม่ซ้ำราย (HN)', uniquePatients],
    ['จำนวนหัตถการรวมทุกประเภท (ครั้ง)', totalProcedures],
    ['มูลค่าบริการรวม (บาท)', totalRevenue],
    [],
    ['ตารางสรุปจำนวนหัตถการ แยกตามประเภทสิทธิการรักษา'],
    crossTabHeader,
    ...crossTabRows,
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoA);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปประจำเดือน');

  // Sheet 2: Coverage Breakdown
  const coverageRows = COVERAGE_OPTIONS.map((cov) => {
    const matching = activeVisits.filter((v) => v.coverageType === cov.code);
    const pct = activeVisits.length > 0 ? ((matching.length / activeVisits.length) * 100).toFixed(1) : '0.0';
    const fee = matching.reduce((sum, v) => sum + v.feeAmount, 0);
    return {
      รหัสสิทธิ: cov.code,
      ประเภทสิทธิการรักษา: cov.label,
      'จำนวนครั้งรับบริการ': matching.length,
      'สัดส่วน (%)': Number(pct),
      'มูลค่าบริการ (บาท)': fee,
    };
  });
  const wsCoverage = XLSX.utils.json_to_sheet(coverageRows);
  XLSX.utils.book_append_sheet(wb, wsCoverage, 'แยกตามสิทธิ');

  // Sheet 3: Procedure Breakdown
  const procRows = allProcedures.map((proc) => {
    const count = activeVisits.filter((v) => v.procedures.includes(proc.code)).length;
    const pct = totalProcedures > 0 ? ((count / totalProcedures) * 100).toFixed(1) : '0.0';
    return {
      รหัสหัตถการ: proc.hisCode,
      รายการหัตถการ: proc.label,
      'จำนวนครั้ง': count,
      'สัดส่วน (%)': Number(pct),
    };
  });
  const wsProc = XLSX.utils.json_to_sheet(procRows);
  XLSX.utils.book_append_sheet(wb, wsProc, 'แยกตามหัตถการ');

  // Sheet 4: Detailed Visit List
  const detailRows = monthVisits.map((v, idx) => ({
    ลำดับ: idx + 1,
    วันที่: formatThaiDate(v.visitDate),
    เวลา: v.visitTime,
    HN: v.hn,
    'ชื่อ-นามสกุล': v.patientName,
    เบอร์โทร: v.phone,
    สิทธิการรักษา: getCoverageLabel(v.coverageType),
    หัตถการที่รับบริการ: v.procedures.map((p) => getProcedureLabel(p)).join(', '),
    'อาการ / ICD-10-TM': v.diagnosis,
    แพทย์แผนไทย: v.practitioner,
    'ค่าบริการ (บาท)': v.feeAmount,
    สถานะ: VISIT_STATUS_LABELS[v.status].label,
    แหล่งข้อมูล: SOURCE_LABELS[v.source],
    หมายเหตุ: v.notes,
  }));
  const wsDetails = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetails, 'รายชื่อผู้รับบริการ');

  XLSX.writeFile(wb, `รายงานแพทย์แผนไทย_${monthKey}.xlsx`);
}

export function exportVisitsToCsv(filename: string, visits: VisitRecord[]): void {
  const headers = [
    'วันที่',
    'เวลา',
    'HN',
    'ชื่อ-นามสกุล',
    'เบอร์โทร',
    'สิทธิการรักษา',
    'หัตถการ',
    'อาการ/วินิจฉัย',
    'แพทย์ผู้รักษา',
    'ค่าบริการ',
    'สถานะ',
    'แหล่งข้อมูล',
  ];

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = visits.map((v) =>
    [
      v.visitDate,
      v.visitTime,
      v.hn,
      v.patientName,
      v.phone,
      getCoverageLabel(v.coverageType),
      v.procedures.map((p: ProcedureCode) => getProcedureLabel(p)).join(' / '),
      v.diagnosis,
      v.practitioner,
      v.feeAmount,
      VISIT_STATUS_LABELS[v.status].label,
      SOURCE_LABELS[v.source],
    ]
      .map(escapeCsv)
      .join(','),
  );

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadSampleOpdExcel(dateStr: string): void {
  const rows = buildSampleGeneralOpdObjects(dateStr);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'OPD_All_Departments');
  XLSX.writeFile(wb, `ตัวอย่างไฟล์_OPD_รวมทุกแผนก_${dateStr}.xlsx`);
}

export function buildCrossTabMatrix(
  visits: VisitRecord[],
): Record<string, Record<CoverageType, number>> {
  const allProcedures = collectAllProcedureEntries(visits);
  const matrix: Record<string, Record<CoverageType, number>> = {};
  for (const proc of allProcedures) {
    matrix[proc.code] = {
      UC: 0,
      CSMBS: 0,
      SSS: 0,
      LGO: 0,
      SELF_PAY: 0,
      OTHER: 0,
    };
  }
  for (const v of visits) {
    if (v.status === 'cancelled') continue;
    for (const proc of v.procedures) {
      if (!matrix[proc]) {
        matrix[proc] = { UC: 0, CSMBS: 0, SSS: 0, LGO: 0, SELF_PAY: 0, OTHER: 0 };
      }
      matrix[proc][v.coverageType] = (matrix[proc][v.coverageType] ?? 0) + 1;
    }
  }
  return matrix;
}
