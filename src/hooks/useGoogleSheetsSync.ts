import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { LocalClinicState } from '../lib/localClinicStore';
import {
  backupClinicToGoogleSheets,
  computeClinicFingerprint,
  connectGoogleSheets,
  disconnectGoogleSheets,
  fetchClinicBackupFromGoogleSheets,
  getGoogleSheetsAccessToken,
  initGoogleSheetsAuth,
  loadGoogleSheetsMeta,
  saveGoogleSheetsMeta,
  SheetsAuthExpiredError,
  type GoogleSheetsLinkMeta,
} from '../lib/googleSheetsBackup';

export type SyncPhase = 'idle' | 'syncing' | 'error';

export interface GoogleSheetsSyncController {
  googleUser: User | null;
  accessToken: string | null;
  isConnected: boolean;
  connecting: boolean;
  linkedMeta: GoogleSheetsLinkMeta | null;
  realtimeEnabled: boolean;
  syncPhase: SyncPhase;
  lastError: string | null;
  clearError: () => void;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  manualBackup: (createNew: boolean, targetSpreadsheetId?: string) => Promise<GoogleSheetsLinkMeta | null>;
  fetchRemotePreview: (targetSpreadsheetId: string) => Promise<{
    state: LocalClinicState;
    meta: GoogleSheetsLinkMeta;
  } | null>;
  applyRestoredState: (state: LocalClinicState, meta: GoogleSheetsLinkMeta) => void;
  enableRealtimeSync: (targetSpreadsheetId?: string) => Promise<boolean>;
  disableRealtimeSync: () => void;
  syncNow: () => Promise<void>;
}

const PUSH_DEBOUNCE_MS = 2000;
const PULL_INTERVAL_MS = 20000;

export function useGoogleSheetsSync(
  clinicState: LocalClinicState,
  onApplyRemoteState: (remoteState: LocalClinicState) => void,
  onNotify: (message: string) => void,
): GoogleSheetsSyncController {
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleSheetsAccessToken(),
  );
  const [connecting, setConnecting] = useState(false);
  const [linkedMeta, setLinkedMeta] = useState<GoogleSheetsLinkMeta | null>(() =>
    loadGoogleSheetsMeta(),
  );
  const [realtimeEnabled, setRealtimeEnabled] = useState(false);
  const [syncPhase, setSyncPhase] = useState<SyncPhase>('idle');
  const [lastError, setLastError] = useState<string | null>(null);

  const stateRef = useRef(clinicState);
  stateRef.current = clinicState;

  const accessTokenRef = useRef(accessToken);
  accessTokenRef.current = accessToken;

  const linkedMetaRef = useRef(linkedMeta);
  linkedMetaRef.current = linkedMeta;

  const realtimeEnabledRef = useRef(realtimeEnabled);
  realtimeEnabledRef.current = realtimeEnabled;

  const inFlightRef = useRef(false);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsub = initGoogleSheetsAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setRealtimeEnabled(false);
      },
    );
    return unsub;
  }, []);

  const handleSyncError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof SheetsAuthExpiredError) {
        setAccessToken(null);
        setGoogleUser(null);
        setRealtimeEnabled(false);
        setSyncPhase('error');
        setLastError(err.message);
        onNotify('สิทธิ์เชื่อมต่อ Google Sheets หมดอายุ กรุณาเชื่อมต่อใหม่เพื่อซิงค์ต่อ');
        return;
      }
      const msg = err instanceof Error ? err.message : fallbackMessage;
      setSyncPhase('error');
      setLastError(msg);
    },
    [onNotify],
  );

  const connect = useCallback(async () => {
    setConnecting(true);
    setLastError(null);
    try {
      const res = await connectGoogleSheets();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      onNotify(`เชื่อมต่อบัญชี ${res.user.email || 'Google'} สำเร็จแล้ว`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อบัญชี Google ได้';
      if (msg.includes('popup-closed-by-user')) {
        setLastError('ปิดหน้าต่างเชื่อมต่อก่อนเสร็จสิ้น กรุณากดปุ่มเชื่อมต่อใหม่อีกครั้ง');
      } else if (msg.includes('unauthorized-domain')) {
        setLastError(
          'โดเมนนี้ยังไม่ได้เพิ่มในรายการ Authorized domains ของ Firebase Authentication จึงไม่สามารถเชื่อมต่อ Google จากโดเมนนี้ได้',
        );
      } else {
        setLastError(msg);
      }
    } finally {
      setConnecting(false);
    }
  }, [onNotify]);

  const disconnect = useCallback(async () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setRealtimeEnabled(false);
    lastSyncedFingerprintRef.current = null;
    await disconnectGoogleSheets();
    setGoogleUser(null);
    setAccessToken(null);
    setSyncPhase('idle');
    setLastError(null);
    onNotify('ตัดการเชื่อมต่อบัญชี Google แล้ว');
  }, [onNotify]);

  const manualBackup = useCallback(
    async (
      createNew: boolean,
      targetSpreadsheetId?: string,
    ): Promise<GoogleSheetsLinkMeta | null> => {
      const token = accessTokenRef.current;
      if (!token) {
        setLastError('กรุณาเชื่อมต่อบัญชี Google ก่อนสำรองข้อมูล');
        return null;
      }

      const resolvedTargetId = createNew
        ? undefined
        : targetSpreadsheetId?.trim() || linkedMetaRef.current?.spreadsheetId || undefined;

      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const current = stateRef.current;
        const fp = computeClinicFingerprint(current);
        const meta = await backupClinicToGoogleSheets(current, token, resolvedTargetId);
        lastSyncedFingerprintRef.current = fp;
        setLinkedMeta(meta);
        setSyncPhase('idle');
        onNotify(
          resolvedTargetId
            ? 'อัปเดตข้อมูลสำรองลง Google Sheets เรียบร้อยแล้ว'
            : 'สร้างไฟล์สำรองข้อมูลบน Google Sheets เรียบร้อยแล้ว',
        );
        return meta;
      } catch (err) {
        handleSyncError(err, 'ไม่สามารถสำรองข้อมูลลง Google Sheets ได้');
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleSyncError, onNotify],
  );

  const fetchRemotePreview = useCallback(
    async (
      targetSpreadsheetId: string,
    ): Promise<{ state: LocalClinicState; meta: GoogleSheetsLinkMeta } | null> => {
      const token = accessTokenRef.current;
      if (!token) {
        setLastError('กรุณาเชื่อมต่อบัญชี Google ก่อนดึงข้อมูล');
        return null;
      }
      if (!targetSpreadsheetId.trim()) {
        setLastError('กรุณาวางลิงก์หรือรหัสไฟล์ Google Sheet ที่ต้องการดึงข้อมูล');
        return null;
      }

      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const res = await fetchClinicBackupFromGoogleSheets(targetSpreadsheetId.trim(), token);
        setSyncPhase('idle');
        return res;
      } catch (err) {
        handleSyncError(err, 'ไม่สามารถอ่านข้อมูลจาก Google Sheets ได้');
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleSyncError],
  );

  const applyRestoredState = useCallback(
    (restored: LocalClinicState, meta: GoogleSheetsLinkMeta) => {
      saveGoogleSheetsMeta(meta);
      setLinkedMeta(meta);
      lastSyncedFingerprintRef.current = computeClinicFingerprint(restored);
      onApplyRemoteState(restored);
      onNotify(
        `กู้คืนข้อมูลจาก Google Sheets สำเร็จ (${restored.visits.length} รายการรับบริการ, ${restored.appointments.length} นัดหมาย)`,
      );
    },
    [onApplyRemoteState, onNotify],
  );

  const enableRealtimeSync = useCallback(
    async (targetSpreadsheetId?: string): Promise<boolean> => {
      const token = accessTokenRef.current;
      if (!token) {
        setLastError('กรุณาเชื่อมต่อบัญชี Google ก่อนเปิดซิงค์แบบเรียลไทม์');
        return false;
      }

      const resolvedTargetId =
        targetSpreadsheetId?.trim() || linkedMetaRef.current?.spreadsheetId || undefined;

      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const current = stateRef.current;
        const fp = computeClinicFingerprint(current);
        const meta = await backupClinicToGoogleSheets(current, token, resolvedTargetId);
        lastSyncedFingerprintRef.current = fp;
        setLinkedMeta(meta);
        setRealtimeEnabled(true);
        setSyncPhase('idle');
        onNotify('เปิดซิงค์ข้อมูลกับ Google Sheets แบบเรียลไทม์แล้ว');
        return true;
      } catch (err) {
        handleSyncError(err, 'ไม่สามารถเริ่มซิงค์ข้อมูลกับ Google Sheets ได้');
        return false;
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleSyncError, onNotify],
  );

  const disableRealtimeSync = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setRealtimeEnabled(false);
    setSyncPhase('idle');
    onNotify('หยุดการซิงค์อัตโนมัติกับ Google Sheets ชั่วคราวแล้ว');
  }, [onNotify]);

  const pushIfChanged = useCallback(async () => {
    const token = accessTokenRef.current;
    const meta = linkedMetaRef.current;
    if (!realtimeEnabledRef.current || !token || !meta?.spreadsheetId || inFlightRef.current) {
      return;
    }

    const current = stateRef.current;
    const fp = computeClinicFingerprint(current);
    if (fp === lastSyncedFingerprintRef.current) {
      return;
    }

    inFlightRef.current = true;
    setSyncPhase('syncing');
    setLastError(null);
    try {
      const updatedMeta = await backupClinicToGoogleSheets(current, token, meta.spreadsheetId);
      lastSyncedFingerprintRef.current = fp;
      setLinkedMeta(updatedMeta);
      setSyncPhase('idle');
    } catch (err) {
      handleSyncError(err, 'ซิงค์อัตโนมัติไปยัง Google Sheets ไม่สำเร็จ');
    } finally {
      inFlightRef.current = false;
    }
  }, [handleSyncError]);

  const pullRemoteIfClean = useCallback(
    async (notifyOnNoChange = false) => {
      const token = accessTokenRef.current;
      const meta = linkedMetaRef.current;
      if (!realtimeEnabledRef.current || !token || !meta?.spreadsheetId || inFlightRef.current) {
        return;
      }

      const localFp = computeClinicFingerprint(stateRef.current);
      if (lastSyncedFingerprintRef.current && localFp !== lastSyncedFingerprintRef.current) {
        // Local has pending unsynced edits — push first instead of overwriting local edits
        await pushIfChanged();
        return;
      }

      inFlightRef.current = true;
      setSyncPhase('syncing');
      try {
        const remote = await fetchClinicBackupFromGoogleSheets(meta.spreadsheetId, token);
        const remoteFp = computeClinicFingerprint(remote.state);
        if (remoteFp !== lastSyncedFingerprintRef.current) {
          lastSyncedFingerprintRef.current = remoteFp;
          const mergedMeta: GoogleSheetsLinkMeta = {
            ...meta,
            spreadsheetTitle: remote.meta.spreadsheetTitle,
            lastBackupAt: remote.meta.lastBackupAt ?? meta.lastBackupAt,
          };
          saveGoogleSheetsMeta(mergedMeta);
          setLinkedMeta(mergedMeta);
          onApplyRemoteState({
            ...remote.state,
            importLogs: stateRef.current.importLogs,
          });
          onNotify('อัปเดตข้อมูลล่าสุดจาก Google Sheets อัตโนมัติแล้ว');
        } else if (notifyOnNoChange) {
          onNotify('ข้อมูลตรงกับ Google Sheets ล่าสุดแล้ว');
        }
        setSyncPhase('idle');
      } catch (err) {
        handleSyncError(err, 'ไม่สามารถตรวจสอบการอัปเดตจาก Google Sheets ได้');
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleSyncError, onApplyRemoteState, onNotify, pushIfChanged],
  );

  const syncNow = useCallback(async () => {
    const token = accessTokenRef.current;
    const meta = linkedMetaRef.current;
    if (!token || !meta?.spreadsheetId) return;

    const localFp = computeClinicFingerprint(stateRef.current);
    if (localFp !== lastSyncedFingerprintRef.current) {
      await pushIfChanged();
      onNotify('ซิงค์ข้อมูลล่าสุดขึ้น Google Sheets เรียบร้อยแล้ว');
    } else {
      await pullRemoteIfClean(true);
    }
  }, [onNotify, pullRemoteIfClean, pushIfChanged]);

  // Outbound debounced push whenever local clinic data changes while real-time sync is ON
  useEffect(() => {
    if (!realtimeEnabled || !accessToken || !linkedMeta?.spreadsheetId) return;

    const localFp = computeClinicFingerprint(clinicState);
    if (localFp === lastSyncedFingerprintRef.current) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void pushIfChanged();
    }, PUSH_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [clinicState, realtimeEnabled, accessToken, linkedMeta?.spreadsheetId, pushIfChanged]);

  // Inbound periodic poll while real-time sync is ON & browser tab is visible
  useEffect(() => {
    if (!realtimeEnabled || !accessToken || !linkedMeta?.spreadsheetId) return;

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void pullRemoteIfClean(false);
    }, PULL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pullRemoteIfClean(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [realtimeEnabled, accessToken, linkedMeta?.spreadsheetId, pullRemoteIfClean]);

  return {
    googleUser,
    accessToken,
    isConnected: Boolean(googleUser && accessToken),
    connecting,
    linkedMeta,
    realtimeEnabled,
    syncPhase,
    lastError,
    clearError: () => setLastError(null),
    connect,
    disconnect,
    manualBackup,
    fetchRemotePreview,
    applyRestoredState,
    enableRealtimeSync,
    disableRealtimeSync,
    syncNow,
  };
}
