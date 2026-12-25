import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalClinicState } from '../lib/localClinicStore';
import {
  clearSyncParamFromWindowLocation,
  computeClinicFingerprint,
  extractSyncUrlFromWindowLocation,
  isGoogleSheetEditUrl,
  loadGoogleSheetsMeta,
  loadSyncTombstones,
  mergeClinicStates,
  mergeSyncTombstones,
  normalizeWebAppUrl,
  pruneTombstones,
  pullClinicFromAppsScript,
  saveGoogleSheetsMeta,
  saveSyncTombstones,
  syncClinicWithAppsScript,
  type GoogleSheetsLinkMeta,
  type SyncTombstones,
} from '../lib/googleSheetsBackup';

export type SyncPhase = 'idle' | 'syncing' | 'error';

export interface GoogleSheetsSyncController {
  isConnected: boolean;
  linkedMeta: GoogleSheetsLinkMeta | null;
  realtimeEnabled: boolean;
  syncPhase: SyncPhase;
  lastError: string | null;
  clearError: () => void;
  connectWebApp: (
    rawUrl: string,
    mode?: 'merge' | 'pull_only',
  ) => Promise<GoogleSheetsLinkMeta | null>;
  disconnect: () => void;
  setRealtimeEnabled: (enabled: boolean) => void;
  syncNow: () => Promise<void>;
  forceOverwriteSheet: (targetWebAppUrl?: string) => Promise<GoogleSheetsLinkMeta | null>;
  fetchRemotePreview: (targetWebAppUrl: string) => Promise<{
    state: LocalClinicState;
    meta: GoogleSheetsLinkMeta;
    tombstones: SyncTombstones;
  } | null>;
  applyRestoredState: (
    state: LocalClinicState,
    meta: GoogleSheetsLinkMeta,
    tombstones?: SyncTombstones,
  ) => void;
}

const PUSH_DEBOUNCE_MS = 750;
const PULL_INTERVAL_MS = 6000;

function collectAllRecordIds(state: LocalClinicState): Set<string> {
  const ids = new Set<string>();
  for (const v of state.visits) ids.add(v.id);
  for (const a of state.appointments) ids.add(a.id);
  for (const c of state.closedDates) ids.add(c.id);
  return ids;
}

export function useGoogleSheetsSync(
  clinicState: LocalClinicState,
  onApplyRemoteState: (remoteState: LocalClinicState) => void,
  onNotify: (message: string) => void,
): GoogleSheetsSyncController {
  const [linkedMeta, setLinkedMeta] = useState<GoogleSheetsLinkMeta | null>(() =>
    loadGoogleSheetsMeta(),
  );
  const [syncPhase, setSyncPhase] = useState<SyncPhase>('idle');
  const [lastError, setLastError] = useState<string | null>(null);

  const stateRef = useRef(clinicState);
  stateRef.current = clinicState;

  const linkedMetaRef = useRef(linkedMeta);
  linkedMetaRef.current = linkedMeta;

  const tombstonesRef = useRef<SyncTombstones>(loadSyncTombstones());
  const inFlightRef = useRef(false);
  const pendingPushRef = useRef(false);
  const localMutationSeqRef = useRef(0);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const lastObservedIdsRef = useRef<Set<string>>(collectAllRecordIds(clinicState));
  const lastRevisionRef = useRef<number | null>(linkedMeta?.lastRevision ?? null);
  const debounceTimerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const lastRemoteAppliedStateRef = useRef<LocalClinicState | null>(null);

  const realtimeEnabled = Boolean(linkedMeta?.webAppUrl && linkedMeta?.realtimeEnabled);
  const isConnected = Boolean(linkedMeta?.webAppUrl);

  const persistMeta = useCallback((next: GoogleSheetsLinkMeta | null) => {
    saveGoogleSheetsMeta(next);
    linkedMetaRef.current = next;
    setLinkedMeta(next);
  }, []);

  const persistTombstones = useCallback((next: SyncTombstones) => {
    const cleaned = pruneTombstones(next);
    tombstonesRef.current = cleaned;
    saveSyncTombstones(cleaned);
  }, []);

  const validateUrlOrSetError = useCallback((rawUrl: string): string | null => {
    if (isGoogleSheetEditUrl(rawUrl)) {
      setLastError(
        'ลิงก์นี้เป็นลิงก์หน้าแก้ไข Google Sheet — กรุณาวางลิงก์ "Web app URL" จาก Apps Script (ขึ้นต้นด้วย https://script.google.com/macros/s/.../exec) เพื่อให้ซิงค์ได้หลายเครื่องพร้อมกันโดยไม่ต้องล็อกอิน Google',
      );
      return null;
    }
    const normalized = normalizeWebAppUrl(rawUrl);
    if (!normalized) {
      setLastError(
        'ลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ Web app URL ที่ขึ้นต้นด้วย https://script.google.com/macros/s/.../exec',
      );
      return null;
    }
    return normalized;
  }, []);

  // Track genuine local edits/deletions (immune to React StrictMode & remote applies)
  useEffect(() => {
    if (clinicState === lastRemoteAppliedStateRef.current) {
      lastObservedIdsRef.current = collectAllRecordIds(clinicState);
      return;
    }

    const currentIds = collectAllRecordIds(clinicState);
    const prevIds = lastObservedIdsRef.current;

    localMutationSeqRef.current += 1;

    if (linkedMetaRef.current?.webAppUrl) {
      let changed = false;
      const nextTombstones: SyncTombstones = { ...tombstonesRef.current };
      const now = Date.now();

      for (const prevId of prevIds) {
        if (!currentIds.has(prevId)) {
          nextTombstones[prevId] = now;
          changed = true;
        }
      }
      for (const curId of currentIds) {
        if (curId in nextTombstones) {
          delete nextTombstones[curId];
          changed = true;
        }
      }

      if (changed) {
        persistTombstones(nextTombstones);
      }
    }

    lastObservedIdsRef.current = currentIds;
  }, [clinicState, persistTombstones]);

  /**
   * Applies remote state safely. When `mergeWithLocal` is true (all background pulls & syncs),
   * remote records are merged with the latest `stateRef.current` so any appointment/visit saved
   * while a network request was in flight can NEVER be overwritten or lost.
   * Returns `needsFollowUpPush: true` if merged state has local changes not yet in the sheet.
   */
  const applyRemoteResultSafely = useCallback(
    (
      remoteState: LocalClinicState,
      meta: GoogleSheetsLinkMeta,
      remoteTombstones: SyncTombstones,
      revision: number,
      options: {
        mergeWithLocal: boolean;
        notifyText?: string;
      },
    ): { needsFollowUpPush: boolean } => {
      const currentLocal = stateRef.current;
      const localFp = computeClinicFingerprint(currentLocal);
      const remoteFp = computeClinicFingerprint(remoteState);

      const combinedTombstones = options.mergeWithLocal
        ? mergeSyncTombstones(tombstonesRef.current, remoteTombstones)
        : pruneTombstones(remoteTombstones);

      const finalState: LocalClinicState = options.mergeWithLocal
        ? mergeClinicStates(currentLocal, remoteState, combinedTombstones)
        : {
            ...remoteState,
            importLogs: currentLocal.importLogs,
          };

      const finalFp = computeClinicFingerprint(finalState);
      const needsFollowUpPush = options.mergeWithLocal && finalFp !== remoteFp;

      lastSyncedFingerprintRef.current = remoteFp;
      lastRevisionRef.current = revision;
      persistTombstones(combinedTombstones);
      persistMeta(meta);

      if (finalFp !== localFp) {
        lastRemoteAppliedStateRef.current = finalState;
        lastObservedIdsRef.current = collectAllRecordIds(finalState);
        onApplyRemoteState(finalState);
        if (options.notifyText) {
          onNotify(options.notifyText);
        }
      }

      return { needsFollowUpPush };
    },
    [onApplyRemoteState, onNotify, persistMeta, persistTombstones],
  );

  const pushMergeRef = useRef<(notifySuccess?: boolean) => Promise<void>>(async () => {});

  const schedulePendingPushFlush = useCallback(() => {
    if (!pendingPushRef.current) return;
    if (!linkedMetaRef.current?.webAppUrl) {
      pendingPushRef.current = false;
      return;
    }
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      if (pendingPushRef.current && !inFlightRef.current) {
        void pushMergeRef.current(false);
      }
    }, 80);
  }, []);

  const pushMerge = useCallback(
    async (notifySuccess = false) => {
      const meta = linkedMetaRef.current;
      if (!meta?.webAppUrl) return;
      if (inFlightRef.current) {
        pendingPushRef.current = true;
        return;
      }

      pendingPushRef.current = false;
      const seqAtStart = localMutationSeqRef.current;
      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const result = await syncClinicWithAppsScript(
          meta.webAppUrl,
          stateRef.current,
          tombstonesRef.current,
          'sync',
          meta.realtimeEnabled,
        );
        const { needsFollowUpPush } = applyRemoteResultSafely(
          result.state,
          result.meta,
          result.tombstones,
          result.revision,
          {
            mergeWithLocal: true,
            notifyText: notifySuccess ? undefined : 'ผสานข้อมูลล่าสุดจากเครื่องอื่นเรียบร้อยแล้ว',
          },
        );
        if (needsFollowUpPush || localMutationSeqRef.current !== seqAtStart) {
          pendingPushRef.current = true;
        }
        if (notifySuccess) {
          onNotify('ซิงค์ข้อมูลล่าสุดกับ Google Sheet เรียบร้อยแล้ว');
        }
        setSyncPhase('idle');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'ซิงค์ข้อมูลกับ Google Sheet ไม่สำเร็จ';
        setSyncPhase('error');
        setLastError(msg);
      } finally {
        inFlightRef.current = false;
        if (pendingPushRef.current && linkedMetaRef.current?.realtimeEnabled) {
          schedulePendingPushFlush();
        }
      }
    },
    [applyRemoteResultSafely, onNotify, schedulePendingPushFlush],
  );

  pushMergeRef.current = pushMerge;

  const pullLatest = useCallback(
    async (notifyIfUpToDate = false) => {
      const meta = linkedMetaRef.current;
      if (!meta?.webAppUrl || inFlightRef.current) return;

      const localFpBefore = computeClinicFingerprint(stateRef.current);
      if (
        pendingPushRef.current ||
        (lastSyncedFingerprintRef.current && localFpBefore !== lastSyncedFingerprintRef.current)
      ) {
        await pushMerge(notifyIfUpToDate);
        return;
      }

      const seqAtStart = localMutationSeqRef.current;
      inFlightRef.current = true;
      setSyncPhase('syncing');
      try {
        const result = await pullClinicFromAppsScript(
          meta.webAppUrl,
          stateRef.current.importLogs,
          meta.realtimeEnabled,
        );
        const currentLocalFp = computeClinicFingerprint(stateRef.current);
        const remoteFp = computeClinicFingerprint(result.state);
        const mutatedDuringPull = localMutationSeqRef.current !== seqAtStart;

        const { needsFollowUpPush } = applyRemoteResultSafely(
          result.state,
          result.meta,
          result.tombstones,
          result.revision,
          {
            mergeWithLocal: true,
            notifyText:
              !mutatedDuringPull && remoteFp !== currentLocalFp
                ? 'อัปเดตข้อมูลล่าสุดจากเครื่องอื่นผ่าน Google Sheet แล้ว'
                : undefined,
          },
        );

        if (needsFollowUpPush || mutatedDuringPull) {
          pendingPushRef.current = true;
        } else if (remoteFp === currentLocalFp && notifyIfUpToDate) {
          onNotify('ข้อมูลตรงกับ Google Sheet ล่าสุดแล้ว');
        }

        setSyncPhase('idle');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลล่าสุดจาก Google Sheet ได้';
        setSyncPhase('error');
        setLastError(msg);
      } finally {
        inFlightRef.current = false;
        if (pendingPushRef.current && linkedMetaRef.current?.realtimeEnabled) {
          schedulePendingPushFlush();
        }
      }
    },
    [applyRemoteResultSafely, onNotify, pushMerge, schedulePendingPushFlush],
  );

  const connectWebApp = useCallback(
    async (
      rawUrl: string,
      mode: 'merge' | 'pull_only' = 'merge',
    ): Promise<GoogleSheetsLinkMeta | null> => {
      const normalized = validateUrlOrSetError(rawUrl);
      if (!normalized) return null;

      pendingPushRef.current = false;
      const seqAtStart = localMutationSeqRef.current;
      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const result =
          mode === 'pull_only'
            ? await pullClinicFromAppsScript(normalized, stateRef.current.importLogs, true)
            : await syncClinicWithAppsScript(
                normalized,
                stateRef.current,
                tombstonesRef.current,
                'sync',
                true,
              );

        const { needsFollowUpPush } = applyRemoteResultSafely(
          result.state,
          result.meta,
          result.tombstones,
          result.revision,
          { mergeWithLocal: mode !== 'pull_only' },
        );
        if (mode !== 'pull_only' && (needsFollowUpPush || localMutationSeqRef.current !== seqAtStart)) {
          pendingPushRef.current = true;
        }
        setSyncPhase('idle');
        onNotify(
          `เชื่อมต่อซิงค์เรียลไทม์กับ "${result.meta.spreadsheetTitle || 'Google Sheet'}" เรียบร้อยแล้ว`,
        );
        return result.meta;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'ไม่สามารถเชื่อมต่อ Google Sheet Web App ได้ กรุณาตรวจสอบลิงก์และสิทธิ์ Anyone';
        setSyncPhase('error');
        setLastError(msg);
        return null;
      } finally {
        inFlightRef.current = false;
        if (pendingPushRef.current && linkedMetaRef.current?.realtimeEnabled) {
          schedulePendingPushFlush();
        }
      }
    },
    [applyRemoteResultSafely, onNotify, schedulePendingPushFlush, validateUrlOrSetError],
  );

  const disconnect = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    pendingPushRef.current = false;
    lastSyncedFingerprintRef.current = null;
    lastRevisionRef.current = null;
    persistTombstones({});
    persistMeta(null);
    setSyncPhase('idle');
    setLastError(null);
    onNotify('ยกเลิกการเชื่อมต่อซิงค์ Google Sheet บนเครื่องนี้แล้ว');
  }, [onNotify, persistMeta, persistTombstones]);

  const setRealtimeEnabled = useCallback(
    (enabled: boolean) => {
      const currentMeta = linkedMetaRef.current;
      if (!currentMeta) return;
      if (!enabled && debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      persistMeta({ ...currentMeta, realtimeEnabled: enabled });
      setSyncPhase('idle');
      onNotify(
        enabled
          ? 'เปิดซิงค์ข้อมูลหลายเครื่องแบบเรียลไทม์แล้ว'
          : 'พักการซิงค์อัตโนมัติชั่วคราวแล้ว',
      );
    },
    [onNotify, persistMeta],
  );

  const syncNow = useCallback(async () => {
    const meta = linkedMetaRef.current;
    if (!meta?.webAppUrl) return;
    await pushMerge(true);
  }, [pushMerge]);

  const forceOverwriteSheet = useCallback(
    async (targetWebAppUrl?: string): Promise<GoogleSheetsLinkMeta | null> => {
      const raw = targetWebAppUrl?.trim() || linkedMetaRef.current?.webAppUrl || '';
      const normalized = validateUrlOrSetError(raw);
      if (!normalized) return null;

      pendingPushRef.current = false;
      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const result = await syncClinicWithAppsScript(
          normalized,
          stateRef.current,
          {},
          'replace',
          linkedMetaRef.current?.realtimeEnabled ?? true,
        );
        applyRemoteResultSafely(result.state, result.meta, {}, result.revision, {
          mergeWithLocal: true,
        });
        setSyncPhase('idle');
        onNotify('เขียนทับข้อมูลทั้งหมดลง Google Sheet เรียบร้อยแล้ว');
        return result.meta;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลง Google Sheet ได้';
        setSyncPhase('error');
        setLastError(msg);
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [applyRemoteResultSafely, onNotify, validateUrlOrSetError],
  );

  const fetchRemotePreview = useCallback(
    async (
      targetWebAppUrl: string,
    ): Promise<{
      state: LocalClinicState;
      meta: GoogleSheetsLinkMeta;
      tombstones: SyncTombstones;
    } | null> => {
      const normalized = validateUrlOrSetError(targetWebAppUrl);
      if (!normalized) return null;

      inFlightRef.current = true;
      setSyncPhase('syncing');
      setLastError(null);
      try {
        const res = await pullClinicFromAppsScript(
          normalized,
          stateRef.current.importLogs,
          linkedMetaRef.current?.realtimeEnabled ?? true,
        );
        setSyncPhase('idle');
        return { state: res.state, meta: res.meta, tombstones: res.tombstones };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจาก Google Sheet ได้';
        setSyncPhase('error');
        setLastError(msg);
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [validateUrlOrSetError],
  );

  const applyRestoredState = useCallback(
    (
      restored: LocalClinicState,
      meta: GoogleSheetsLinkMeta,
      tombstones: SyncTombstones = {},
    ) => {
      const nextState: LocalClinicState = {
        ...restored,
        importLogs: stateRef.current.importLogs,
      };
      const restoredFp = computeClinicFingerprint(nextState);
      pendingPushRef.current = false;
      lastSyncedFingerprintRef.current = restoredFp;
      lastRevisionRef.current = meta.lastRevision ?? null;
      persistTombstones(tombstones);
      persistMeta(meta);
      lastRemoteAppliedStateRef.current = nextState;
      lastObservedIdsRef.current = collectAllRecordIds(nextState);
      onApplyRemoteState(nextState);
      onNotify(
        `ดึงข้อมูลจาก Google Sheet สำเร็จ (${nextState.visits.length} ผู้รับบริการ, ${nextState.appointments.length} นัดหมาย)`,
      );
    },
    [onApplyRemoteState, onNotify, persistMeta, persistTombstones],
  );

  // Auto-connect when Device 2 opens the shared link (?sync=<webAppUrl>)
  const didBootstrapRef = useRef(false);
  useEffect(() => {
    if (didBootstrapRef.current) return;
    didBootstrapRef.current = true;

    const sharedSyncUrl = extractSyncUrlFromWindowLocation();
    if (sharedSyncUrl) {
      clearSyncParamFromWindowLocation();
      const hasLocalData =
        stateRef.current.visits.length > 0 || stateRef.current.appointments.length > 0;
      void connectWebApp(sharedSyncUrl, hasLocalData ? 'merge' : 'pull_only');
      return;
    }

    // Resume live multi-device sync safely on reload (merges with local, never overwrites unsynced data)
    const existing = linkedMetaRef.current;
    if (existing?.webAppUrl && existing.realtimeEnabled) {
      void pullLatest(false);
    }
  }, [connectWebApp, pullLatest]);

  // Outbound debounced merge-push whenever local clinic state changes
  useEffect(() => {
    if (!realtimeEnabled || !linkedMeta?.webAppUrl) return;
    if (clinicState === lastRemoteAppliedStateRef.current) return;

    const localFp = computeClinicFingerprint(clinicState);
    if (localFp === lastSyncedFingerprintRef.current) return;

    pendingPushRef.current = true;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void pushMerge(false);
    }, PUSH_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [clinicState, realtimeEnabled, linkedMeta?.webAppUrl, pushMerge]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
      }
    };
  }, []);

  // Inbound periodic poll every 6s while visible + instant sync on tab focus
  useEffect(() => {
    if (!realtimeEnabled || !linkedMeta?.webAppUrl) return;

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void pullLatest(false);
    }, PULL_INTERVAL_MS);

    const handleResume = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void pullLatest(false);
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [realtimeEnabled, linkedMeta?.webAppUrl, pullLatest]);

  return {
    isConnected,
    linkedMeta,
    realtimeEnabled,
    syncPhase,
    lastError,
    clearError: () => setLastError(null),
    connectWebApp,
    disconnect,
    setRealtimeEnabled,
    syncNow,
    forceOverwriteSheet,
    fetchRemotePreview,
    applyRestoredState,
  };
}
