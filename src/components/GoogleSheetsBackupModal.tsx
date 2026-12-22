import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  PlusCircle,
  Radio,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LocalClinicState } from '../lib/localClinicStore';
import { extractSpreadsheetId } from '../lib/googleSheetsBackup';
import type { GoogleSheetsSyncController } from '../hooks/useGoogleSheetsSync';
import { ConfirmDialog } from './ConfirmDialog';

interface GoogleSheetsBackupModalProps {
  open: boolean;
  clinicState: LocalClinicState;
  sync: GoogleSheetsSyncController;
  onClose: () => void;
}

function formatThaiTimestamp(iso?: string): string {
  if (!iso) return 'ยังไม่เคยซิงค์ข้อมูล';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function GoogleSheetsBackupModal({
  open,
  clinicState,
  sync,
  onClose,
}: GoogleSheetsBackupModalProps) {
  const [sheetInput, setSheetInput] = useState(() => sync.linkedMeta?.spreadsheetUrl || '');
  const [localError, setLocalError] = useState<string | null>(null);

  const [pendingDialog, setPendingDialog] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setLocalError(null);
      sync.clearError();
      if (sync.linkedMeta?.spreadsheetUrl && !sheetInput) {
        setSheetInput(sync.linkedMeta.spreadsheetUrl);
      }
    }
  }, [open, sync.linkedMeta?.spreadsheetUrl]);

  useEffect(() => {
    if (sync.linkedMeta?.spreadsheetUrl) {
      setSheetInput(sync.linkedMeta.spreadsheetUrl);
    }
  }, [sync.linkedMeta?.spreadsheetUrl]);

  if (!open) return null;

  const parsedInputId = extractSpreadsheetId(sheetInput);
  const effectiveTargetId = parsedInputId || sync.linkedMeta?.spreadsheetId || '';
  const isBusy = sync.syncPhase === 'syncing' || sync.connecting;
  const displayError = localError || sync.lastError;

  const countsText = `ผู้รับบริการ ${clinicState.visits.length} รายการ, นัดหมาย ${clinicState.appointments.length} รายการ และวันปิดรับนัด ${clinicState.closedDates.length} วัน`;

  const handleToggleRealtime = () => {
    setLocalError(null);
    if (sync.realtimeEnabled) {
      sync.disableRealtimeSync();
      return;
    }

    setPendingDialog({
      title: effectiveTargetId
        ? 'ยืนยันเปิดซิงค์แบบเรียลไทม์กับ Google Sheet นี้?'
        : 'ยืนยันสร้างไฟล์และเปิดซิงค์แบบเรียลไทม์?',
      description: effectiveTargetId
        ? `เมื่อเปิดซิงค์แบบเรียลไทม์ ระบบจะอัปเดตข้อมูลล่าสุด (${countsText}) ขึ้น Google Sheet นี้โดยอัตโนมัติทุกครั้งที่มีการเพิ่ม/แก้ไขข้อมูล (ภายใน 2 วินาที) และตรวจสอบการอัปเดตจากเครื่องอื่นทุก 20 วินาที`
        : `ระบบจะสร้างไฟล์ Google Sheet สำรองใหม่พร้อมข้อมูลปัจจุบัน (${countsText}) จากนั้นจะซิงค์ข้อมูลอัตโนมัติทุกครั้งที่มีการเพิ่ม/แก้ไขข้อมูล และตรวจสอบการเปลี่ยนแปลงทุก 20 วินาที`,
      confirmLabel: 'ยืนยันเปิดซิงค์เรียลไทม์',
      tone: 'warning',
      onConfirm: async () => {
        await sync.enableRealtimeSync(effectiveTargetId || undefined);
      },
    });
  };

  const requestManualBackup = (createNew: boolean) => {
    setLocalError(null);
    const targetId = createNew ? '' : effectiveTargetId;

    setPendingDialog({
      title: targetId
        ? 'ยืนยันการอัปเดตข้อมูลทับใน Google Sheet เดิม?'
        : 'ยืนยันการสร้าง Google Sheet สำรองข้อมูลใหม่?',
      description: targetId
        ? `ระบบจะเขียนทับข้อมูลใน 4 แท็บ (ทะเบียนผู้รับบริการ, ตารางนัดหมาย, วันปิดรับนัด, ข้อมูลคลินิก) ของไฟล์ที่เชื่อมต่ออยู่ด้วยข้อมูลล่าสุด (${countsText})`
        : `ระบบจะสร้างไฟล์ Google Sheet ใหม่ในบัญชี Google ของคุณ และบันทึกข้อมูลคลินิกทั้งหมด (${countsText})`,
      confirmLabel: targetId ? 'ยืนยันอัปเดตลง Google Sheet' : 'ยืนยันสร้างไฟล์สำรองใหม่',
      tone: 'warning',
      onConfirm: async () => {
        const meta = await sync.manualBackup(createNew, targetId || undefined);
        if (meta?.spreadsheetUrl) {
          setSheetInput(meta.spreadsheetUrl);
        }
      },
    });
  };

  const handlePrepareRestore = async () => {
    setLocalError(null);
    if (!effectiveTargetId) {
      setLocalError('กรุณาวางลิงก์หรือรหัสไฟล์ Google Sheet ที่ต้องการดึงข้อมูล');
      return;
    }

    const preview = await sync.fetchRemotePreview(effectiveTargetId);
    if (!preview) return;

    setPendingDialog({
      title: `ยืนยันการกู้คืนข้อมูลจาก "${preview.meta.spreadsheetTitle}"?`,
      description: `พบข้อมูลใน Google Sheet: ผู้รับบริการ ${preview.state.visits.length} รายการ, นัดหมาย ${preview.state.appointments.length} รายการ และวันปิดรับนัด ${preview.state.closedDates.length} วัน การกู้คืนจะแทนที่ข้อมูลปัจจุบันบนเครื่องนี้`,
      confirmLabel: 'ยืนยันกู้คืนข้อมูล',
      tone: 'danger',
      onConfirm: async () => {
        sync.applyRestoredState(preview.state, preview.meta);
        setSheetInput(preview.meta.spreadsheetUrl);
        onClose();
      },
    });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 motion-backdrop-enter"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !isBusy) {
            onClose();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gsheets-backup-title"
          className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-[26px] w-full max-w-xl overflow-hidden shadow-2xl motion-modal-enter max-h-[90vh] flex flex-col"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[var(--bento-mint)] text-[var(--bento-ink)] flex items-center justify-center shrink-0 shadow-xs">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="gsheets-backup-title"
                  className="font-display text-base font-extrabold text-[var(--ink-primary)] truncate"
                >
                  ซิงค์ & สำรองข้อมูล Google Sheets
                </h2>
                <p className="text-xs text-[var(--ink-subtle)] truncate">
                  รองรับทั้งซิงค์อัตโนมัติแบบเรียลไทม์และการสำรอง/กู้คืนด้วยตนเอง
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

          <div className="p-6 space-y-5 overflow-y-auto">
            {/* Current local data summary */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-[var(--bento-lavender-soft)] px-3.5 py-3 text-center">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">ผู้รับบริการ</p>
                <p className="font-display text-xl font-extrabold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {clinicState.visits.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--bento-amber)]/45 px-3.5 py-3 text-center">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">ตารางนัดหมาย</p>
                <p className="font-display text-xl font-extrabold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {clinicState.appointments.length}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--bento-mint)]/45 px-3.5 py-3 text-center">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">วันปิดรับนัด</p>
                <p className="font-display text-xl font-extrabold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {clinicState.closedDates.length}
                </p>
              </div>
            </div>

            {/* Connection Section */}
            {!sync.isConnected ? (
              <div className="rounded-[22px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    เชื่อมต่อ Google เพื่อเปิดใช้งานซิงค์ & สำรองข้อมูล
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    การใช้งานคลินิกประจำวันยังคงเปิดใช้ได้ทันทีโดยไม่ต้องล็อกอิน การเชื่อมต่อด้านล่างใช้เฉพาะตอนที่คุณต้องการซิงค์แบบเรียลไทม์ หรือสำรอง/กู้คืนข้อมูลกับ Google Sheets เท่านั้น
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void sync.connect()}
                    disabled={sync.connecting}
                    className="tactile-press inline-flex items-center gap-3 px-5 h-11 rounded-full bg-white text-[#1f1f1f] border border-[#dadce0] hover:bg-[#f8faff] shadow-xs text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      className="w-5 h-5 shrink-0"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                    <span>
                      {sync.connecting ? 'กำลังเชื่อมต่อ Google...' : 'Sign in with Google'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-[var(--ink-subtle)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>ขอสิทธิ์เฉพาะ Google Sheets และถามยืนยันก่อนเปิดซิงค์หรือเขียนข้อมูลทุกครั้ง</span>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Connected Account Pill */}
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                        เชื่อมต่อแล้ว:{' '}
                        {sync.googleUser?.email || sync.googleUser?.displayName || 'บัญชี Google'}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] truncate">
                        ซิงค์ล่าสุด: {formatThaiTimestamp(sync.linkedMeta?.lastBackupAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void sync.disconnect()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[var(--ink-muted)] hover:text-rose-700 bg-[var(--surface-card)] border border-[var(--border-hairline)] cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3 h-3" />
                    ตัดการเชื่อมต่อ
                  </button>
                </div>

                {/* Real-time Sync Toggle Card */}
                <div
                  className={`rounded-[22px] border p-4 space-y-3 transition-colors ${
                    sync.realtimeEnabled
                      ? 'border-emerald-300 dark:border-emerald-800 bg-[var(--bento-mint)]/35'
                      : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          sync.realtimeEnabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[var(--surface-card)] text-[var(--ink-muted)] border border-[var(--border-hairline)]'
                        }`}
                      >
                        <Radio className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-[var(--ink-primary)]">
                          ซิงค์อัตโนมัติแบบเรียลไทม์ (Real-time Sync)
                        </p>
                        <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed mt-0.5">
                          ส่งข้อมูลขึ้น Google Sheets อัตโนมัติภายใน 2 วินาทีหลังแก้ไข และดึงข้อมูลอัปเดตจากเครื่องอื่นทุก 20 วินาที
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={sync.realtimeEnabled}
                      aria-label="เปิดหรือปิดซิงค์อัตโนมัติแบบเรียลไทม์"
                      disabled={isBusy}
                      onClick={handleToggleRealtime}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                        sync.realtimeEnabled
                          ? 'bg-emerald-600'
                          : 'bg-[var(--border-hairline)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          sync.realtimeEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {sync.realtimeEnabled && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-600/15">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        {sync.syncPhase === 'syncing' ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            กำลังซิงค์ข้อมูลกับ Google Sheets...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            เปิดซิงค์อัตโนมัติอยู่ — ทำงานต่อเนื่องแม้ปิดหน้าต่างนี้
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void sync.syncNow()}
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[11px] font-bold text-[var(--ink-primary)] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 text-[var(--accent)] ${
                            sync.syncPhase === 'syncing' ? 'animate-spin' : ''
                          }`}
                        />
                        ซิงค์ทันที
                      </button>
                    </div>
                  )}
                </div>

                {/* Linked Spreadsheet Input */}
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                    <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    ลิงก์หรือรหัสไฟล์ Google Sheet เป้าหมาย (เว้นว่างเพื่อสร้างไฟล์ใหม่)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={sheetInput}
                      onChange={(e) => setSheetInput(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 px-3.5 py-2.5 text-xs bg-[var(--surface-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                    />
                    {sync.linkedMeta?.spreadsheetUrl && (
                      <a
                        href={sync.linkedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                        เปิดไฟล์
                      </a>
                    )}
                  </div>
                  {sync.linkedMeta && (
                    <p className="text-[11px] text-[var(--ink-subtle)] truncate">
                      ไฟล์ที่เชื่อมอยู่:{' '}
                      <span className="font-semibold text-[var(--ink-muted)]">
                        {sync.linkedMeta.spreadsheetTitle}
                      </span>
                    </p>
                  )}
                </div>

                {/* Manual Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => requestManualBackup(false)}
                    className="bento-pill-primary inline-flex items-center justify-center gap-2 px-4 h-11 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {sync.syncPhase === 'syncing' ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <CloudUpload className="w-4 h-4" />
                    )}
                    <span>
                      {effectiveTargetId
                        ? 'อัปเดตสำรองลงไฟล์นี้'
                        : 'สร้าง Google Sheet สำรองใหม่'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || !effectiveTargetId}
                    onClick={() => void handlePrepareRestore()}
                    className="tactile-press inline-flex items-center justify-center gap-2 px-4 h-11 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                  >
                    {sync.syncPhase === 'syncing' ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <CloudDownload className="w-4 h-4 text-[var(--accent)]" />
                    )}
                    <span>ดึงข้อมูลจาก Google Sheet</span>
                  </button>
                </div>

                {effectiveTargetId && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => requestManualBackup(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer disabled:opacity-50"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    หรือสร้างไฟล์ Google Sheet สำรองฉบับใหม่แยกต่างหาก
                  </button>
                )}
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-800 dark:text-rose-200 leading-relaxed"
              >
                {displayError}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDialog)}
        title={pendingDialog?.title ?? ''}
        description={pendingDialog?.description ?? ''}
        confirmLabel={pendingDialog?.confirmLabel ?? 'ยืนยัน'}
        tone={pendingDialog?.tone ?? 'warning'}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setPendingDialog(null);
        }}
        onConfirm={async () => {
          if (!pendingDialog) return;
          setConfirmBusy(true);
          try {
            await pendingDialog.onConfirm();
            setPendingDialog(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
    </>
  );
}
