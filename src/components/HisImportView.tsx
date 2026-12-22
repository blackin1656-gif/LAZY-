import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Filter,
  Plus,
  RefreshCw,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { HisImportLog, RawHisRow, VisitRecord } from '../types/clinic';
import {
  DEFAULT_TTM_PRACTITIONER,
  getCoverageLabel,
  getProcedureLabel,
} from '../types/clinic';
import { formatCurrencyTHB, formatThaiDate, getTodayISO } from '../lib/dateUtils';
import { downloadSampleOpdExcel } from '../lib/exportUtils';
import {
  buildSampleGeneralOpdObjects,
  classifyHisRecords,
  parseHisFile,
  type HisMatchMode,
} from '../lib/hisParser';

interface HisImportViewProps {
  existingVisits: VisitRecord[];
  importLogs: HisImportLog[];
  departmentKeywords: string[];
  defaultPractitioner: string;
  onUpdateKeywords: (keywords: string[]) => Promise<void>;
  onImportRows: (
    sourceName: string,
    totalRows: number,
    ttmMatchedRows: number,
    skippedDuplicates: number,
    selectedRows: RawHisRow[],
  ) => Promise<number>;
}

export function HisImportView({
  existingVisits,
  importLogs,
  departmentKeywords,
  defaultPractitioner,
  onUpdateKeywords,
  onImportRows,
}: HisImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceName, setSourceName] = useState<string>('');
  const [rawObjectsCache, setRawObjectsCache] = useState<Record<string, unknown>[]>([]);
  const [parsedRows, setParsedRows] = useState<RawHisRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewFilter, setPreviewFilter] = useState<'ttm_only' | 'all'>('ttm_only');
  const [newKeyword, setNewKeyword] = useState('');
  const [practitionerFilter, setPractitionerFilter] = useState(
    defaultPractitioner || DEFAULT_TTM_PRACTITIONER,
  );
  const [matchMode, setMatchMode] = useState<HisMatchMode>('or');
  const [savingKeywords, setSavingKeywords] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  const applyClassification = (
    objects: Record<string, unknown>[],
    keywords: string[],
    label: string,
    practKeyword = practitionerFilter,
    mode: HisMatchMode = matchMode,
  ) => {
    const classified = classifyHisRecords(
      objects,
      keywords,
      existingVisits,
      defaultPractitioner,
      practKeyword,
      mode,
    );
    setRawObjectsCache(objects);
    setParsedRows(classified);
    setSourceName(label);
    const autoSelected = new Set(
      classified
        .filter((row) => row.isTtmMatched && !row.isDuplicate)
        .map((row) => row.rowId),
    );
    setSelectedIds(autoSelected);
    setImportSuccessMsg(null);
    setParseError(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setImportSuccessMsg(null);
    try {
      const { rawObjects, classified } = await parseHisFile(
        file,
        departmentKeywords,
        existingVisits,
        defaultPractitioner,
        practitionerFilter,
        matchMode,
      );
      if (classified.length === 0) {
        setParseError(
          'ไม่พบแถวข้อมูลผู้ป่วยในไฟล์ กรุณาตรวจสอบหัวตาราง (HN, ชื่อ-สกุล, จุดส่งตรวจ, ผู้ตรวจ)',
        );
        return;
      }
      setRawObjectsCache(rawObjects);
      setParsedRows(classified);
      setSourceName(file.name);
      const autoSelected = new Set(
        classified
          .filter((row) => row.isTtmMatched && !row.isDuplicate)
          .map((row) => row.rowId),
      );
      setSelectedIds(autoSelected);
    } catch {
      setParseError('ไม่สามารถอ่านไฟล์ได้ กรุณาเลือกไฟล์ Excel (.xlsx, .xls) หรือ CSV ที่ถูกต้อง');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePullSampleOpdQueue = () => {
    const today = getTodayISO();
    const objects = buildSampleGeneralOpdObjects(today);
    applyClassification(
      objects,
      departmentKeywords,
      `OPD_Queue_${today} (ระบบผู้ป่วยปกติ)`,
      practitionerFilter,
      matchMode,
    );
  };

  const handlePractitionerFilterChange = (val: string) => {
    setPractitionerFilter(val);
    if (rawObjectsCache.length > 0) {
      applyClassification(rawObjectsCache, departmentKeywords, sourceName, val, matchMode);
    }
  };

  const handleMatchModeChange = (mode: HisMatchMode) => {
    setMatchMode(mode);
    if (rawObjectsCache.length > 0) {
      applyClassification(
        rawObjectsCache,
        departmentKeywords,
        sourceName,
        practitionerFilter,
        mode,
      );
    }
  };

  const handleAddKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyword.trim();
    if (!trimmed || departmentKeywords.includes(trimmed)) {
      setNewKeyword('');
      return;
    }
    const next = [...departmentKeywords, trimmed].slice(0, 20);
    setSavingKeywords(true);
    try {
      await onUpdateKeywords(next);
      setNewKeyword('');
      if (rawObjectsCache.length > 0) {
        applyClassification(rawObjectsCache, next, sourceName, practitionerFilter, matchMode);
      }
    } finally {
      setSavingKeywords(false);
    }
  };

  const handleRemoveKeyword = async (kw: string) => {
    if (departmentKeywords.length <= 1) return;
    const next = departmentKeywords.filter((item) => item !== kw);
    setSavingKeywords(true);
    try {
      await onUpdateKeywords(next);
      if (rawObjectsCache.length > 0) {
        applyClassification(rawObjectsCache, next, sourceName, practitionerFilter, matchMode);
      }
    } finally {
      setSavingKeywords(false);
    }
  };

  const ttmMatchedRows = useMemo(
    () => parsedRows.filter((r) => r.isTtmMatched),
    [parsedRows],
  );
  const nonTtmCount = parsedRows.length - ttmMatchedRows.length;
  const duplicateCount = useMemo(
    () => ttmMatchedRows.filter((r) => r.isDuplicate).length,
    [ttmMatchedRows],
  );

  const displayedRows = useMemo(
    () => (previewFilter === 'ttm_only' ? ttmMatchedRows : parsedRows),
    [previewFilter, ttmMatchedRows, parsedRows],
  );

  const toggleRow = (rowId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    const selectedRows = parsedRows.filter((r) => selectedIds.has(r.rowId));
    if (selectedRows.length === 0) return;

    setImporting(true);
    setParseError(null);
    try {
      const count = await onImportRows(
        sourceName || 'HIS_OPD_Import',
        parsedRows.length,
        ttmMatchedRows.length,
        duplicateCount,
        selectedRows,
      );
      setImportSuccessMsg(
        `นำเข้าผู้ป่วยแพทย์แผนไทยเข้าสู่ทะเบียนเรียบร้อยแล้ว ${count} รายการ (คัดกรองออกจากผู้ป่วยปกติทั้งหมด ${parsedRows.length} ราย)`,
      );
      setParsedRows([]);
      setRawObjectsCache([]);
      setSelectedIds(new Set());
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างการนำเข้าข้อมูล');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--ink-primary)] tracking-[-0.025em]">
            ดึงข้อมูลผู้ป่วยแพทย์แผนไทยจากระบบคีย์ผู้ป่วยปกติ (HIS / OPD)
          </h1>
          <p className="text-sm text-[var(--ink-muted)] mt-0.5">
            นำเข้าไฟล์ทะเบียนผู้ป่วยรวมทุกจุดส่งตรวจ แล้วคัดกรองเฉพาะจุดส่งตรวจ &ldquo;แพทย์แผนไทย&rdquo; และผู้ตรวจ &ldquo;{practitionerFilter || DEFAULT_TTM_PRACTITIONER}&rdquo; พร้อมตรวจจับข้อมูลซ้ำอัตโนมัติ
          </p>
        </div>

        <button
          type="button"
          onClick={() => downloadSampleOpdExcel(getTodayISO())}
          className="tactile-press inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[var(--accent)]" />
          ดาวน์โหลดไฟล์ตัวอย่าง OPD (.xlsx)
        </button>
      </div>

      {importSuccessMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/70 flex items-center gap-3 text-sm text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span>{importSuccessMsg}</span>
        </div>
      )}

      {parseError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-sm text-rose-800 dark:text-rose-200">
          {parseError}
        </div>
      )}

      {/* Two-Column Source Input + Auto-Filter Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Upload / Pull Source (Focused Card) */}
        <div className="lg:col-span-7 surface-card rounded-[26px] p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">
              1. เลือกแหล่งข้อมูลจากระบบผู้ป่วยปกติ
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
              รองรับไฟล์ <span className="font-mono">.xlsx</span>, <span className="font-mono">.xls</span> และ{' '}
              <span className="font-mono">.csv</span> ที่มีคอลัมน์ HN, ชื่อ-สกุล, เบอร์โทร, วันที่,{' '}
              <span className="font-medium text-[var(--ink-primary)]">จุดส่งตรวจ</span>,{' '}
              <span className="font-medium text-[var(--ink-primary)]">ผู้ตรวจ</span>, สิทธิการรักษา และหัตถการ (รวมทุกจุดตรวจได้ ระบบจะคัดเฉพาะแพทย์แผนไทยให้อัตโนมัติ)
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bento-tile flex flex-col items-start gap-2.5 p-5 text-left bg-[var(--bento-sky)] text-[var(--bento-ink)] cursor-pointer"
              >
                <div className="w-10 h-10 rounded-[14px] bg-white/80 dark:bg-black/25 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-display text-sm font-extrabold">อัปโหลดไฟล์จาก HOSxP / JHCIS</p>
                  <p className="text-xs text-[var(--bento-muted)] mt-0.5">
                    เลือกไฟล์ Excel หรือ CSV ที่มีคอลัมน์ จุดส่งตรวจ และ ผู้ตรวจ
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handlePullSampleOpdQueue}
                className="bento-tile flex flex-col items-start gap-2.5 p-5 text-left bg-[var(--bento-lavender)] text-[var(--bento-ink)] cursor-pointer"
              >
                <div className="w-10 h-10 rounded-[14px] bg-white/80 dark:bg-black/25 flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-display text-sm font-extrabold">ทดสอบดึงคิวผู้ป่วยปกติ (OPD)</p>
                  <p className="text-xs text-[var(--bento-muted)] mt-0.5">
                    จำลองไฟล์ 10 รายทุกจุดส่งตรวจ เพื่อดูการคัดกรองเฉพาะแพทย์แผนไทยและผู้ตรวจ
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[var(--border-hairline)] text-xs text-[var(--ink-muted)] leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-[var(--ink-primary)]">เงื่อนไขคัดกรองที่ใช้งานอยู่:</span>
            <span>จุดส่งตรวจ = &ldquo;แพทย์แผนไทย&rdquo;</span>
            <span aria-hidden="true">·</span>
            <span>ผู้ตรวจ = &ldquo;{practitionerFilter || 'ไม่จำกัด'}&rdquo;</span>
            <span aria-hidden="true">·</span>
            <span>
              {matchMode === 'or'
                ? 'โหมดตรงอย่างใดอย่างหนึ่ง (OR)'
                : 'โหมดต้องตรงทั้งคู่ (AND)'}
            </span>
          </div>
        </div>

        {/* Keyword & Practitioner Rules Config */}
        <div className="lg:col-span-5 surface-card rounded-[26px] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                2. กฎคัดกรองจุดส่งตรวจและผู้ตรวจ
              </h2>
            </div>

            {/* Practitioner filter */}
            <div>
              <label
                htmlFor="his-practitioner-filter"
                className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] mb-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                ชื่อผู้ตรวจ (คอลัมน์ &ldquo;ผู้ตรวจ&rdquo;)
              </label>
              <input
                id="his-practitioner-filter"
                type="text"
                value={practitionerFilter}
                onChange={(e) => handlePractitionerFilterChange(e.target.value)}
                maxLength={100}
                placeholder="เช่น ขวัญจุฑา พุดซ้อน"
                className="w-full px-3 py-2 text-xs bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
              />
              <p className="text-[11px] text-[var(--ink-subtle)] mt-1">
                คัดกรองผู้ป่วยที่ตรวจโดยแพทย์แผนไทยประจำคลินิกโดยตรง (เว้นว่างหากไม่กรองชื่อผู้ตรวจ)
              </p>
            </div>

            {/* Match mode segmented selector */}
            <div>
              <p className="text-xs font-medium text-[var(--ink-muted)] mb-1.5">รูปแบบการจับคู่เงื่อนไข</p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleMatchModeChange('or')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    matchMode === 'or'
                      ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  จุดส่งตรวจ หรือ ผู้ตรวจ
                </button>
                <button
                  type="button"
                  onClick={() => handleMatchModeChange('and')}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    matchMode === 'and'
                      ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  ต้องตรงทั้งสองอย่าง
                </button>
              </div>
            </div>

            {/* Department / Service Point keywords */}
            <div>
              <p className="text-xs font-medium text-[var(--ink-muted)] mb-2">
                คำค้นจุดส่งตรวจ / แผนก (คอลัมน์ &ldquo;จุดส่งตรวจ&rdquo;)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {departmentKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[var(--ink-primary)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md"
                  >
                    <span>{kw}</span>
                    {departmentKeywords.length > 1 && (
                      <button
                        type="button"
                        disabled={savingKeywords}
                        onClick={() => handleRemoveKeyword(kw)}
                        aria-label={`ลบคำค้น ${kw}`}
                        className="text-[var(--ink-subtle)] hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleAddKeyword} className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              maxLength={40}
              placeholder="เพิ่มคำค้นจุดส่งตรวจ เช่น คลินิกนวด, 015"
              className="flex-1 px-3 py-2 text-xs bg-[var(--surface-subtle)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] border border-[var(--border-hairline)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={savingKeywords || !newKeyword.trim()}
              className="bento-pill-primary inline-flex items-center gap-1 px-4 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มคำค้น
            </button>
          </form>
        </div>
      </div>

      {/* Preview & Selection Table */}
      {parsedRows.length > 0 && (
        <div className="surface-card rounded-[26px] overflow-hidden">
          <div className="p-5 border-b border-[var(--border-hairline)] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-[var(--ink-subtle)]">
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent)]" />
                <span className="font-semibold text-[var(--ink-primary)]">{sourceName}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)] tabular-nums">
                <span>ผู้ป่วยทั้งหมดในระบบปกติ {parsedRows.length} ราย</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[var(--accent)]">
                  คัดกรองเฉพาะแพทย์แผนไทยได้ {ttmMatchedRows.length} ราย
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--ink-subtle)]">ตัดจุดส่งตรวจอื่นออก {nonTtmCount} ราย</span>
                {duplicateCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-400">พบซ้ำในระบบแล้ว {duplicateCount} ราย</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('ttm_only')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewFilter === 'ttm_only'
                      ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  เฉพาะแพทย์แผนไทย ({ttmMatchedRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewFilter === 'all'
                      ? 'bg-[var(--surface-card)] text-[var(--ink-primary)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  ดูทั้งหมด ({parsedRows.length})
                </button>
              </div>

              <button
                type="button"
                disabled={importing || selectedIds.size === 0}
                onClick={handleConfirmImport}
                className="bento-pill-primary inline-flex items-center gap-2 px-5 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${importing ? 'animate-spin' : ''}`} />
                {importing
                  ? 'กำลังนำเข้าข้อมูล...'
                  : `นำเข้าสู่ทะเบียนแพทย์แผนไทย (${selectedIds.size} ราย)`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink-subtle)]">
                  <th className="py-3 px-4 w-10">เลือก</th>
                  <th className="py-3 px-4 whitespace-nowrap">วันที่ / เวลา</th>
                  <th className="py-3 px-4 whitespace-nowrap">HN / ผู้ป่วย</th>
                  <th className="py-3 px-4 whitespace-nowrap">จุดส่งตรวจ · ผู้ตรวจ</th>
                  <th className="py-3 px-4 whitespace-nowrap">สิทธิการรักษา</th>
                  <th className="py-3 px-4">หัตถการที่จับคู่ได้</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">ค่าใช้จ่ายทั้งหมด</th>
                  <th className="py-3 px-4 whitespace-nowrap">ผลการคัดกรอง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {displayedRows.map((row) => {
                  const checked = selectedIds.has(row.rowId);
                  return (
                    <tr
                      key={row.rowId}
                      className={`transition-colors ${
                        !row.isTtmMatched
                          ? 'bg-[var(--surface-subtle)]/60 text-[var(--ink-subtle)]'
                          : 'hover:bg-[var(--surface-subtle)]/75'
                      }`}
                    >
                      <td className="py-3 px-4 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(row.rowId)}
                          className="accent-[var(--accent)] cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap font-mono tabular-nums">
                        <p className={row.isTtmMatched ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-subtle)]'}>
                          {formatThaiDate(row.visitDate)}
                        </p>
                        <p className="text-[var(--ink-subtle)]">{row.visitTime}</p>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <p
                          className={`font-medium ${row.isTtmMatched ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-subtle)]'}`}
                        >
                          {row.patientName}
                        </p>
                        <p className="font-mono text-[var(--ink-subtle)] mt-0.5">
                          {row.hn}
                          {row.phone ? ` · ${row.phone}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <p className={row.isTtmMatched ? 'font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-subtle)]'}>
                          {row.department}
                        </p>
                        <p className="text-[11px] text-[var(--ink-subtle)] mt-0.5">{row.practitioner}</p>
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap text-[var(--ink-muted)]">
                        {getCoverageLabel(row.coverageType, true)}
                      </td>
                      <td className="py-3 px-4 align-top max-w-xs">
                        {row.isTtmMatched ? (
                          <>
                            <p className="font-medium text-[var(--ink-primary)]">
                              {row.procedures.map((p) => getProcedureLabel(p, true)).join(' · ')}
                            </p>
                            {row.diagnosis && (
                              <p className="text-[var(--ink-subtle)] mt-0.5 truncate">{row.diagnosis}</p>
                            )}
                          </>
                        ) : (
                          <p className="truncate">{row.procedureRaw}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono tabular-nums whitespace-nowrap text-[var(--ink-primary)]">
                        {formatCurrencyTHB(row.feeAmount)} บ.
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        {row.isDuplicate ? (
                          <span className="font-medium text-amber-700 dark:text-amber-400">มีในระบบแล้ว (ซ้ำ)</span>
                        ) : row.isTtmMatched ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">{row.matchReason}</span>
                        ) : (
                          <span className="text-[var(--ink-subtle)]">คัดออก · {row.matchReason}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Historical HIS Import Audit Logs */}
      <div className="surface-card rounded-[26px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            ประวัติการดึงข้อมูลจากระบบผู้ป่วยปกติ ({importLogs.length})
          </h2>
        </div>
        {importLogs.length === 0 ? (
          <p className="px-6 py-8 text-xs text-[var(--ink-subtle)] text-center">
            ยังไม่มีประวัติการนำเข้าข้อมูลจากระบบผู้ป่วยปกติ
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-subtle)] font-medium">
                  <th className="py-3 px-5">แหล่งไฟล์ / คิวข้อมูล</th>
                  <th className="py-3 px-5 text-right">OPD ทั้งหมด</th>
                  <th className="py-3 px-5 text-right">ตรงแพทย์แผนไทย</th>
                  <th className="py-3 px-5 text-right">นำเข้าสำเร็จ</th>
                  <th className="py-3 px-5 text-right">ข้ามข้อมูลซ้ำ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {importLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--surface-subtle)]/75">
                    <td className="py-3 px-5 font-medium text-[var(--ink-primary)]">{log.sourceName}</td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[var(--ink-muted)]">
                      {log.totalRows}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[var(--accent)] font-semibold">
                      {log.ttmMatchedRows}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                      {log.importedCount}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-[var(--ink-subtle)]">
                      {log.skippedDuplicates}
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
