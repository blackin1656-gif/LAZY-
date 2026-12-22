/**
 * Phase 0 Security Rules Specification Test Suite (Dirty Dozen Verification)
 * Verifies all 12 adversarial payloads against firestore.rules expectations.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  docId?: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on visits',
    collection: 'visits',
    operation: 'list',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoofing admin account',
    collection: 'visits',
    operation: 'get',
    docId: 'visit_001',
    auth: { uid: 'attacker_uid', email: 'blackin16.56@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant PII get on another clinic staff appointment',
    collection: 'appointments',
    operation: 'get',
    docId: 'appt_ownerA',
    auth: { uid: 'user_B', email: 'b@clinic.th', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unscoped list query attempting to scrape all visits',
    collection: 'visits',
    operation: 'list',
    auth: { uid: 'user_B', email: 'b@clinic.th', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing ownerId on create',
    collection: 'visits',
    operation: 'create',
    docId: 'visit_spoof',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_B', hn: 'HN-001', patientName: 'สมชาย ใจดี' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on visit create',
    collection: 'visits',
    operation: 'create',
    docId: 'visit_ghost',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_A', hn: 'HN-001', isVerified: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path variable ID poisoning with invalid characters',
    collection: 'visits',
    operation: 'create',
    docId: 'invalid$doc!id/with/slash',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Resource exhaustion string overflow on notes (>1000 chars)',
    collection: 'visits',
    operation: 'create',
    docId: 'visit_overflow',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_A', notes: 'x'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Procedure array poisoning with unknown code or oversized array',
    collection: 'visits',
    operation: 'create',
    docId: 'visit_bad_proc',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_A', procedures: ['UNKNOWN_CODE'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client timestamp forgery (createdAt != request.time)',
    collection: 'visits',
    operation: 'create',
    docId: 'visit_fake_time',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_A', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable ownerId or createdAt tampering on update',
    collection: 'visits',
    operation: 'update',
    docId: 'visit_ownerA',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { ownerId: 'user_B', source: 'his_import' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Terminal state update on cancelled record and immutable hisImportLogs update',
    collection: 'hisImportLogs',
    operation: 'update',
    docId: 'log_001',
    auth: { uid: 'user_A', email: 'a@clinic.th', email_verified: true },
    payload: { importedCount: 9999 },
    expected: 'PERMISSION_DENIED',
  },
];
