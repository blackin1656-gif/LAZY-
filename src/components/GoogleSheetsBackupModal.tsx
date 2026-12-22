import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogOut,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LocalClinicState } from '../lib/localClinicStore';
import {
  backupClinicToGoogleSheets,
  connectGoogleSheets,
  disconnectGoogleSheets,
  extractSpreadsheetId,
  fetchClinicBackupFromGoogleSheets,
  getGoogleSheetsAccessToken,
  initGoogleSheetsAuth,
  loadGoogleSheetsMeta,
  saveGoogleSheetsMeta,
  SheetsAuthExpiredError,
  type GoogleSheetsLinkMeta,
} from '../lib/googleSheetsBackup';
import { ConfirmDialog } from './ConfirmDialog';

interface GoogleSheetsBackupModalProps {
  open: boolean;
  clinicState: LocalClinicState;
  onClose: () => void;
  onRestoreState: (restored: LocalClinicState) => void;
  onNotify: (message: string) => void;
}

function formatThaiTimestamp(iso?: string): string {
  if (!iso) return 'ยังไม่เคยสำรองข้อมูล';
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
  onClose,
  onRestoreState,
  onNotify,
}: GoogleSheetsBackupModalProps) {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleSheetsAccessToken(),
  );
  const [connecting, setConnecting] = useState(false);
  const [busyAction, setBusyAction] = useState<'backup' | 'restore' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [linkedMeta, setLinkedMeta] = useState<GoogleSheetsLinkMeta | null>(() =>
    loadGoogleSheetsMeta(),
  );
  const [sheetInput, setSheetInput] = useState(() => loadGoogleSheetsMeta()?.spreadsheetUrl || '');

  const [pendingDialog, setPendingDialog] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    const unsub = initGoogleSheetsAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
      },
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      const saved = loadGoogleSheetsMeta();
      setLinkedMeta(saved);
      if (saved?.spreadsheetUrl && !sheetInput) {
        setSheetInput(saved.spreadsheetUrl);
      }
    }
  }, [open]);

  if (!open) return null;

  const isConnected = Boolean(googleUser && accessToken);
  const parsedInputId = extractSpreadsheetId(sheetInput);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg(null);
    try {
      const res = await connectGoogleSheets();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      onNotify(`เชื่อมต่อบัญชี ${res.user.email || 'Google'} สำเร็จแล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อบัญชี Google ได้';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('ปิดหน้าต่างเชื่อมต่อก่อนเสร็จสิ้น กรุณากดปุ่มเชื่อมต่อใหม่อีกครั้ง');
      } else if (msg.includes('unauthorized-domain')) {
        setErrorMsg(
          'โดเมนนี้ยังไม่ได้เพิ่มในรายการ Authorized domains ของ Firebase Authentication จึงไม่สามารถเชื่อมต่อ Google จากโดเมนนี้ได้',
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    await disconnectGoogleSheets();
    setGoogleUser(null);
    setAccessToken(null);
    setErrorMsg(null);
    onNotify('ตัดการเชื่อมต่อบัญชี Google แล้ว');
  };

  const requestBackup = (createNew: boolean) => {
    if (!accessToken) {
      setErrorMsg('กรุณาเชื่อมต่อบัญชี Google ก่อนสำรองข้อมูล');
      return;
    }

    const targetId = createNew ? '' : parsedInputId || linkedMeta?.spreadsheetId || '';
    const countsText = `ผู้รับบริการ ${clinicState.visits.length} รายการ, นัดหมาย ${clinicState.appointments.length} รายการ และวันปิดรับนัด ${clinicState.closedDates.length} วัน`;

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
        setBusyAction('backup');
        setErrorMsg(null);
        try {
          const meta = await backupClinicToGoogleSheets(
            clinicState,
            accessToken,
            targetId || undefined,
          );
          setLinkedMeta(meta);
          setSheetInput(meta.spreadsheetUrl);
          onNotify(
            targetId
              ? 'อัปเดตข้อมูลสำรองลง Google Sheets เรียบร้อยแล้ว'
              : 'สร้างไฟล์สำรองข้อมูลบน Google Sheets เรียบร้อยแล้ว',
          );
        } catch (err) {
          if (err instanceof SheetsAuthExpiredError) {
            setAccessToken(null);
            setGoogleUser(null);
          }
          setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถสำรองข้อมูลลง Google Sheets ได้');
        } finally {
          setBusyAction(null);
        }
      },
    });
  };

  const handlePrepareRestore = async () => {
    if (!accessToken) {
      setErrorMsg('กรุณาเชื่อมต่อบัญชี Google ก่อนดึงข้อมูล');
      return;
    }

    const targetId = parsedInputId || linkedMeta?.spreadsheetId || '';
    if (!targetId) {
      setErrorMsg('กรุณาวางลิงก์หรือรหัสไฟล์ Google Sheet ที่ต้องการดึงข้อมูล');
      return;
    }

    setBusyAction('restore');
    setErrorMsg(null);
    try {
      const { state, meta } = await fetchClinicBackupFromGoogleSheets(targetId, accessToken);
      setPendingDialog({
        title: `ยืนยันการกู้คืนข้อมูลจาก "${meta.spreadsheetTitle}"?`,
        description: `พบข้อมูลใน Google Sheet: ผู้รับบริการ ${state.visits.length} รายการ, นัดหมาย ${state.appointments.length} รายการ และวันปิดรับนัด ${state.closedDates.length} วัน การกู้คืนจะแทนที่ข้อมูลปัจจุบันบนเครื่องนี้`,
        confirmLabel: 'ยืนยันกู้คืนข้อมูล',
        tone: 'danger',
        onConfirm: async () => {
          saveGoogleSheetsMeta(meta);
          setLinkedMeta(meta);
          setSheetInput(meta.spreadsheetUrl);
          onRestoreState(state);
          onNotify(
            `กู้คืนข้อมูลจาก Google Sheets สำเร็จ (${state.visits.length} รายการรับบริการ, ${state.appointments.length} นัดหมาย)`,
          );
          onClose();
        },
      });
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        setAccessToken(null);
        setGoogleUser(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจาก Google Sheets ได้');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 motion-backdrop-enter"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !busyAction && !connecting) {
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
                  สำรองข้อมูลไปยัง Google Sheets
                </h2>
                <p className="text-xs text-[var(--ink-subtle)] truncate">
                  ส่งออกและกู้คืนข้อมูลคลินิก LAZY ครบทั้ง 4 แท็บในคลิกเดียว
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
            {!isConnected ? (
              <div className="rounded-[22px] border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-[var(--ink-primary)]">
                    เชื่อมต่อ Google เพื่อสำรองข้อมูลลง Google Sheets
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    การใช้งานคลินิกประจำวันยังคงเปิดใช้ได้ทันทีโดยไม่ต้องล็อกอิน การเชื่อมต่อด้านล่างใช้เฉพาะตอนที่คุณต้องการสร้าง อัปเดต หรือดึงข้อมูลสำรองจาก Google Sheets เท่านั้น
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleConnect}
                    disabled={connecting}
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
                      {connecting ? 'กำลังเชื่อมต่อ Google...' : 'Sign in with Google'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-[var(--ink-subtle)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>ขอสิทธิ์เฉพาะ Google Sheets และถามยืนยันทุกครั้งก่อนบันทึกหรือกู้คืนข้อมูล</span>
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
                        เชื่อมต่อแล้ว: {googleUser?.email || googleUser?.displayName || 'บัญชี Google'}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] truncate">
                        สำรองล่าสุด: {formatThaiTimestamp(linkedMeta?.lastBackupAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold text-[var(--ink-muted)] hover:text-rose-700 bg-[var(--surface-card)] border border-[var(--border-hairline)] cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3 h-3" />
                    ตัดการเชื่อมต่อ
                  </button>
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
                    {linkedMeta?.spreadsheetUrl && (
                      <a
                        href={linkedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tactile-press inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                        เปิดไฟล์
                      </a>
                    )}
                  </div>
                  {linkedMeta && (
                    <p className="text-[11px] text-[var(--ink-subtle)] truncate">
                      ไฟล์ล่าสุด: <span className="font-semibold text-[var(--ink-muted)]">{linkedMeta.spreadsheetTitle}</span>
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => requestBackup(false)}
                    className="bento-pill-primary inline-flex items-center justify-center gap-2 px-4 h-11 text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'backup' ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <CloudUpload className="w-4 h-4" />
                    )}
                    <span>
                      {parsedInputId || linkedMeta?.spreadsheetId
                        ? 'อัปเดตสำรองลงไฟล์นี้'
                        : 'สร้าง Google Sheet สำรองใหม่'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null || (!parsedInputId && !linkedMeta?.spreadsheetId)}
                    onClick={handlePrepareRestore}
                    className="tactile-press inline-flex items-center justify-center gap-2 px-4 h-11 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)] border border-[var(--border-hairline)] text-xs font-bold text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'restore' ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <CloudDownload className="w-4 h-4 text-[var(--accent)]" />
                    )}
                    <span>ดึงข้อมูลจาก Google Sheet</span>
                  </button>
                </div>

                {(parsedInputId || linkedMeta?.spreadsheetId) && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => requestBackup(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--accent)] cursor-pointer disabled:opacity-50"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    หรือสร้างไฟล์ Google Sheet สำรองฉบับใหม่แยกต่างหาก
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-800 dark:text-rose-200 leading-relaxed"
              >
                {errorMsg}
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
