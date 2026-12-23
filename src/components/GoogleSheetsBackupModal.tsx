import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Radio,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Unlink,
  X,
} from 'lucide-react';
import type { LocalClinicState } from '../lib/localClinicStore';
import {
  buildDeviceShareSyncUrl,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  isGoogleSheetEditUrl,
  normalizeWebAppUrl,
} from '../lib/googleSheetsBackup';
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

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function GoogleSheetsBackupModal({
  open,
  clinicState,
  sync,
  onClose,
}: GoogleSheetsBackupModalProps) {
  const [webAppInput, setWebAppInput] = useState(() => sync.linkedMeta?.webAppUrl || '');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [showSetupDrawer, setShowSetupDrawer] = useState(false);
  const [showCodePreview, setShowCodePreview] = useState(false);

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
      setWebAppInput(sync.linkedMeta?.webAppUrl || '');
      setShowSetupDrawer(!sync.isConnected);
    }
  }, [open, sync.isConnected, sync.linkedMeta?.webAppUrl]);

  if (!open) return null;

  const isBusy = sync.syncPhase === 'syncing';
  const displayError = localError || sync.lastError;
  const trimmedInput = webAppInput.trim();
  const inputIsSheetUrl = isGoogleSheetEditUrl(trimmedInput);
  const normalizedInput = normalizeWebAppUrl(trimmedInput);
  const effectiveTargetUrl = normalizedInput || sync.linkedMeta?.webAppUrl || '';
  const hasLocalData =
    clinicState.visits.length > 0 ||
    clinicState.appointments.length > 0 ||
    clinicState.closedDates.length > 0;

  const countsText = `ผู้รับบริการ ${clinicState.visits.length} รายการ, นัดหมาย ${clinicState.appointments.length} รายการ และวันปิดรับนัด ${clinicState.closedDates.length} วัน`;

  const handleCopyScript = async () => {
    const ok = await copyTextSafe(GOOGLE_APPS_SCRIPT_TEMPLATE);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2600);
    } else {
      setShowCodePreview(true);
      setLocalError('เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ กรุณาคัดลอกจากกล่องโค้ดด้านล่าง');
    }
  };

  const handleCopyShareLink = async () => {
    if (!sync.linkedMeta?.webAppUrl) return;
    const shareUrl = buildDeviceShareSyncUrl(sync.linkedMeta.webAppUrl);
    const ok = await copyTextSafe(shareUrl);
    if (ok) {
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2600);
    } else {
      setLocalError('ไม่สามารถคัดลอกลิงก์อัตโนมัติได้ กรุณาคัดลอก Web App URL ไปวางในเครื่องที่ 2');
    }
  };

  const handleConnectMerge = async () => {
    setLocalError(null);
    if (!trimmedInput) {
      setLocalError('กรุณาวางลิงก์ Web app URL จาก Google Apps Script ก่อนกดเชื่อมต่อ');
      return;
    }
    const meta = await sync.connectWebApp(trimmedInput, 'merge');
    if (meta) {
      setWebAppInput(meta.webAppUrl);
      setShowSetupDrawer(false);
    }
  };

  const handleConnectPullOnly = async () => {
    setLocalError(null);
    if (!trimmedInput) {
      setLocalError('กรุณาวางลิงก์ Web app URL จาก Google Apps Script ก่อนกดดึงข้อมูล');
      return;
    }
    if (!normalizeWebAppUrl(trimmedInput)) {
      await sync.connectWebApp(trimmedInput, 'pull_only');
      return;
    }

    if (!hasLocalData) {
      const meta = await sync.connectWebApp(trimmedInput, 'pull_only');
      if (meta) {
        setWebAppInput(meta.webAppUrl);
        setShowSetupDrawer(false);
      }
      return;
    }

    const preview = await sync.fetchRemotePreview(trimmedInput);
    if (!preview) return;

    setPendingDialog({
      title: `ยืนยันดึงข้อมูลจาก "${preview.meta.spreadsheetTitle || 'Google Sheet'}" มาแทนเครื่องนี้?`,
      description: `พบข้อมูลใน Google Sheet: ผู้รับบริการ ${preview.state.visits.length} รายการ, นัดหมาย ${preview.state.appointments.length} รายการ และวันปิดรับนัด ${preview.state.closedDates.length} วัน (หากต้องการเก็บข้อมูลเครื่องนี้ไว้ด้วย แนะนำให้กดปุ่ม "เชื่อมต่อ & ซิงค์ผสานข้อมูล 2 เครื่อง" แทน)`,
      confirmLabel: 'ยืนยันดึงข้อมูลมาทับเครื่องนี้',
      tone: 'danger',
      onConfirm: async () => {
        sync.applyRestoredState(
          preview.state,
          { ...preview.meta, realtimeEnabled: true },
          preview.tombstones,
        );
        setWebAppInput(preview.meta.webAppUrl);
        setShowSetupDrawer(false);
      },
    });
  };

  const handlePrepareRestore = async () => {
    setLocalError(null);
    if (!effectiveTargetUrl) {
      setLocalError('กรุณาวางลิงก์ Web app URL ของ Google Sheet ที่ต้องการดึงข้อมูล');
      return;
    }

    const preview = await sync.fetchRemotePreview(effectiveTargetUrl);
    if (!preview) return;

    setPendingDialog({
      title: `ยืนยันดึงข้อมูลจาก "${preview.meta.spreadsheetTitle || 'Google Sheet'}" มาทับเครื่องนี้?`,
      description: `พบข้อมูลใน Google Sheet: ผู้รับบริการ ${preview.state.visits.length} รายการ, นัดหมาย ${preview.state.appointments.length} รายการ และวันปิดรับนัด ${preview.state.closedDates.length} วัน ข้อมูลปัจจุบันบนเครื่องนี้จะถูกแทนที่ทันที`,
      confirmLabel: 'ยืนยันกู้คืนข้อมูล',
      tone: 'danger',
      onConfirm: async () => {
        sync.applyRestoredState(preview.state, preview.meta, preview.tombstones);
        setWebAppInput(preview.meta.webAppUrl);
        onClose();
      },
    });
  };

  const handleRequestForceOverwrite = () => {
    setLocalError(null);
    if (!effectiveTargetUrl) {
      setLocalError('กรุณาวางลิงก์ Web app URL ก่อนบันทึกข้อมูลลง Google Sheet');
      return;
    }

    setPendingDialog({
      title: 'ยืนยันเขียนทับ Google Sheet ด้วยข้อมูลเครื่องนี้ทั้งหมด?',
      description: `ระบบจะล้างและเขียนทับข้อมูลทั้ง 4 แท็บใน Google Sheet ด้วยข้อมูลปัจจุบันบนเครื่องนี้ (${countsText}) การทำงานนี้จะแทนที่ข้อมูลเดิมใน Sheet ที่อาจมาจากเครื่องอื่น`,
      confirmLabel: 'ยืนยันเขียนทับ Google Sheet',
      tone: 'warning',
      onConfirm: async () => {
        await sync.forceOverwriteSheet(effectiveTargetUrl);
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
          className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-[26px] w-full max-w-2xl overflow-hidden shadow-2xl motion-modal-enter max-h-[92vh] flex flex-col"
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
                  ซิงค์ Google Sheets หลายเครื่องพร้อมกัน
                </h2>
                <p className="text-xs text-[var(--ink-subtle)] truncate">
                  เชื่อมผ่าน Apps Script Web App — ไม่ต้องลงชื่อเข้าสู่ระบบ Google บนทุกเครื่อง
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

            {/* Connected State */}
            {sync.isConnected && sync.linkedMeta && (
              <div className="space-y-4">
                {/* Connected Sheet Status */}
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/75 dark:bg-emerald-950/30 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] truncate">
                        เชื่อมต่อแล้ว: {sync.linkedMeta.spreadsheetTitle || 'Google Sheet คลินิก'}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] truncate">
                        ซิงค์ล่าสุด: {formatThaiTimestamp(sync.linkedMeta.lastSyncedAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {sync.linkedMeta.spreadsheetUrl && (
                      <a
                        href={sync.linkedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tactile-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[var(--ink-primary)] bg-[var(--surface-card)] border border-[var(--border-hairline)] hover:border-[var(--accent)]"
                      >
                        <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
                        เปิด Sheet
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => sync.disconnect()}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[var(--ink-muted)] hover:text-rose-700 bg-[var(--surface-card)] border border-[var(--border-hairline)] cursor-pointer disabled:opacity-50"
                    >
                      <Unlink className="w-3 h-3" />
                      ตัดการเชื่อมต่อ
                    </button>
                  </div>
                </div>

                {/* Real-time Multi-Device Sync Card */}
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
                          ซิงค์อัตโนมัติหลายเครื่องแบบเรียลไทม์
                        </p>
                        <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed mt-0.5">
                          ผสานข้อมูล 2 เครื่องขึ้นไปอัตโนมัติทุก 6 วินาที พร้อมระบบล็อกคิวกันเขียนทับกัน และไม่ต้องล็อกอิน Google
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={sync.realtimeEnabled}
                      aria-label="เปิดหรือปิดซิงค์อัตโนมัติแบบเรียลไทม์"
                      disabled={isBusy}
                      onClick={() => sync.setRealtimeEnabled(!sync.realtimeEnabled)}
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/8 dark:border-white/10">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                      {sync.syncPhase === 'syncing' ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          กำลังผสานข้อมูลกับ Google Sheets...
                        </>
                      ) : sync.realtimeEnabled ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          พร้อมซิงค์ 2+ เครื่องต่อเนื่องแม้รีเฟรชหน้าเว็บ
                        </>
                      ) : (
                        <span className="text-[var(--ink-muted)]">
                          พักการซิงค์อัตโนมัติชั่วคราว (กดปุ่มขวาเพื่อซิงค์เองได้)
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void sync.syncNow()}
                      className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[11px] font-bold text-[var(--ink-primary)] hover:border-[var(--accent)] cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 text-[var(--accent)] ${
                          sync.syncPhase === 'syncing' ? 'animate-spin' : ''
                        }`}
                      />
                      ซิงค์ตอนนี้
                    </button>
                  </div>
                </div>

                {/* 1-Click Share to Device 2 Card */}
                <div className="rounded-[22px] border border-[var(--accent)]/25 bg-[var(--bento-lavender-soft)]/75 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-extrabold text-[var(--ink-primary)]">
                        เชื่อมต่อเครื่องที่ 2 / มือถือ / แท็บเล็ตใน 1 คลิก
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed mt-0.5">
                        คัดลอกลิงก์ด้านล่างส่งให้เครื่องที่ 2 (เช่น ทาง LINE) เมื่อเปิดลิงก์ ระบบจะเชื่อมต่อ Google Sheet เดียวกันและซิงค์พร้อมกันทันทีโดยไม่ต้องตั้งค่าใหม่หรือล็อกอิน Google
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="bento-pill-primary inline-flex items-center justify-center gap-2 px-4 h-10 text-xs font-bold cursor-pointer flex-1 sm:flex-none"
                    >
                      {copiedShareLink ? (
                        <>
                          <Check className="w-4 h-4" />
                          คัดลอกลิงก์เชื่อมต่อเครื่องที่ 2 แล้ว!
                        </>
                      ) : (
                        <>
                          <Share2 className="w-4 h-4" />
                          คัดลอกลิงก์เชื่อมต่อเครื่องที่ 2
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Manual Restore / Overwrite Actions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePrepareRestore()}
                    className="tactile-press inline-flex items-center justify-center gap-2 px-4 h-10 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                  >
                    <CloudDownload className="w-4 h-4 text-[var(--accent)]" />
                    <span>ดึงจาก Sheet มาทับเครื่องนี้</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRequestForceOverwrite}
                    className="tactile-press inline-flex items-center justify-center gap-2 px-4 h-10 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>เขียนทับ Sheet ด้วยเครื่องนี้</span>
                  </button>
                </div>

                {/* Toggle to edit Web App URL or view setup guide */}
                <button
                  type="button"
                  onClick={() => setShowSetupDrawer((prev) => !prev)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
                >
                  {showSetupDrawer ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      ซ่อนวิธีตั้งค่าและช่องเปลี่ยนลิงก์ Web App
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-4 h-4" />
                      เปลี่ยนลิงก์ Web App หรือดูวิธีตั้งค่า Apps Script
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Setup & Connect Section (always open when disconnected, collapsible when connected) */}
            {(!sync.isConnected || showSetupDrawer) && (
              <div className="space-y-4">
                <div className="rounded-[22px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4 sm:p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>ไม่ต้องลงชื่อเข้าสู่ระบบ Google · ใช้งานพร้อมกันได้หลายเครื่อง</span>
                    </div>
                    <label
                      htmlFor="webapp-url-input"
                      className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--ink-primary)]"
                    >
                      <Link2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      วางลิงก์ Google Apps Script Web App URL
                    </label>
                    <input
                      id="webapp-url-input"
                      type="url"
                      value={webAppInput}
                      onChange={(e) => {
                        setWebAppInput(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="w-full px-3.5 py-2.5 text-xs bg-[var(--surface-card)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-xl focus:outline-none focus:border-[var(--accent)]"
                    />
                    {inputIsSheetUrl && (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 leading-relaxed">
                        ลิงก์นี้เป็นหน้าแก้ไข Google Sheet — กรุณาทำตาม 4 ขั้นตอนด้านล่างเพื่อคัดลอกลิงก์{' '}
                        <span className="font-bold">Web app URL</span> (ขึ้นต้นด้วย{' '}
                        <code className="font-mono">https://script.google.com/macros/s/.../exec</code>) มาวางแทนค่ะ
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConnectMerge()}
                      className="bento-pill-primary inline-flex items-center justify-center gap-2 px-4 h-11 text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {isBusy ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Radio className="w-4 h-4" />
                      )}
                      <span>เชื่อมต่อ & ซิงค์ผสานข้อมูล 2 เครื่อง</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConnectPullOnly()}
                      className="tactile-press inline-flex items-center justify-center gap-2 px-4 h-11 rounded-full bg-[var(--surface-card)] hover:bg-[var(--border-subtle)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                    >
                      <CloudDownload className="w-4 h-4 text-[var(--accent)]" />
                      <span>ดึงข้อมูลจาก Sheet (สำหรับเครื่องที่ 2)</span>
                    </button>
                  </div>
                </div>

                {/* 4-Step Guide + Copyable Apps Script */}
                <div className="rounded-[22px] border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs sm:text-sm font-extrabold text-[var(--ink-primary)]">
                        วิธีสร้าง Web App URL ใน Google Sheet (ทำครั้งเดียวใช้ได้ทุกเครื่อง)
                      </p>
                      <p className="text-[11px] text-[var(--ink-subtle)] mt-0.5">
                        เมื่อสร้างเสร็จแล้ว เครื่องที่ 2 ไม่ต้องทำซ้ำ แค่เปิดลิงก์แชร์จากเครื่องที่ 1 ได้เลย
                      </p>
                    </div>
                  </div>

                  <ol className="space-y-2.5 text-xs text-[var(--ink-muted)] leading-relaxed">
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[var(--bento-mint)] text-[var(--bento-ink)] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        1
                      </span>
                      <span>
                        เปิดไฟล์ Google Sheet เปล่าของคลินิก แล้วกดเมนู{' '}
                        <strong className="text-[var(--ink-primary)]">ส่วนขยาย (Extensions)</strong>{' '}
                        → <strong className="text-[var(--ink-primary)]">Apps Script</strong>
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[var(--bento-mint)] text-[var(--bento-ink)] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <span>
                        ลบโค้ดเดิมในหน้าจอออกให้หมด กดปุ่ม{' '}
                        <strong className="text-[var(--ink-primary)]">คัดลอกโค้ด Apps Script</strong>{' '}
                        ด้านล่างไปวางแทน แล้วกดบันทึก (ไอคอนแผ่นดิสก์ หรือ Ctrl+S)
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[var(--bento-mint)] text-[var(--bento-ink)] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        3
                      </span>
                      <span>
                        กดปุ่ม <strong className="text-[var(--ink-primary)]">ทำให้ใช้งานได้ (Deploy)</strong>{' '}
                        → <strong className="text-[var(--ink-primary)]">การทำให้ใช้งานได้รายการใหม่ (New deployment)</strong>{' '}
                        → เลือกชนิด <strong className="text-[var(--ink-primary)]">เว็บแอป (Web app)</strong> → ตั้งค่า{' '}
                        <em>ดำเนินการในฐานะ:</em>{' '}
                        <strong className="text-[var(--ink-primary)]">ฉัน (Me)</strong> และ{' '}
                        <em>ผู้ที่มีสิทธิ์เข้าถึง:</em>{' '}
                        <strong className="text-[var(--ink-primary)]">ทุกคน (Anyone)</strong> → กดยืนยันสิทธิ์
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[var(--bento-mint)] text-[var(--bento-ink)] font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        4
                      </span>
                      <span>
                        คัดลอก <strong className="text-[var(--ink-primary)]">URL ของเว็บแอป</strong>{' '}
                        (<code className="font-mono text-[11px]">https://script.google.com/macros/s/.../exec</code>)
                        มาวางในช่องด้านบนแล้วกด <strong className="text-[var(--ink-primary)]">เชื่อมต่อ & ซิงค์ผสานข้อมูล 2 เครื่อง</strong>
                      </span>
                    </li>
                  </ol>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyScript()}
                      className="tactile-press inline-flex items-center gap-2 px-4 h-10 rounded-full bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] text-xs font-bold cursor-pointer shadow-xs"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-4 h-4" />
                          คัดลอกโค้ด Apps Script แล้ว!
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          คัดลอกโค้ด Apps Script
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCodePreview((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      {showCodePreview ? 'ซ่อนโค้ด' : 'ดูโค้ด'}
                    </button>
                  </div>

                  {showCodePreview && (
                    <pre className="p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px] font-mono text-[var(--ink-primary)] overflow-x-auto max-h-56 overflow-y-auto select-all whitespace-pre">
                      {GOOGLE_APPS_SCRIPT_TEMPLATE}
                    </pre>
                  )}
                </div>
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
