import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppointmentRecord,
  ClinicSettings,
  RawHisRow,
  VisitRecord,
} from '../types/clinic';
import { DEFAULT_HIS_KEYWORDS, DEFAULT_TTM_PRACTITIONER } from '../types/clinic';
import { getTodayISO, shiftDateISO } from './dateUtils';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clampString,
  FIELD_LIMITS,
  sanitizeId,
  validateAndSanitizeAppointment,
  validateAndSanitizeVisit,
  type AppointmentInput,
  type VisitInput,
} from './validation';

export async function createVisit(uid: string, input: VisitInput): Promise<string> {
  const check = validateAndSanitizeVisit(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลผู้รับบริการไม่ถูกต้อง');
  }
  const visitId = sanitizeId('visit');
  const path = `visits/${visitId}`;
  try {
    await setDoc(doc(db, 'visits', visitId), {
      ownerId: uid,
      ...check.sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return visitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVisit(
  visitId: string,
  input: Omit<VisitInput, 'source'>,
): Promise<void> {
  const check = validateAndSanitizeVisit({ ...input, source: 'manual' });
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลผู้รับบริการไม่ถูกต้อง');
  }
  const { source: _ignored, ...updatable } = check.sanitized;
  const path = `visits/${visitId}`;
  try {
    await updateDoc(doc(db, 'visits', visitId), {
      ...updatable,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVisit(visitId: string): Promise<void> {
  const path = `visits/${visitId}`;
  try {
    await deleteDoc(doc(db, 'visits', visitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createAppointment(uid: string, input: AppointmentInput): Promise<string> {
  const check = validateAndSanitizeAppointment(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลนัดหมายไม่ถูกต้อง');
  }
  const apptId = sanitizeId('appt');
  const path = `appointments/${apptId}`;
  try {
    await setDoc(doc(db, 'appointments', apptId), {
      ownerId: uid,
      ...check.sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return apptId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAppointment(
  appointmentId: string,
  input: AppointmentInput,
): Promise<void> {
  const check = validateAndSanitizeAppointment(input);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ข้อมูลนัดหมายไม่ถูกต้อง');
  }
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      ...check.sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAppointment(appointmentId: string): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await deleteDoc(doc(db, 'appointments', appointmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildClosedDateDocId(uid: string, dateISO: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  return `${safeUid}_${dateISO}`;
}

export async function saveClosedAppointmentDates(
  uid: string,
  dates: string[],
  reason: string,
  existingByDate: Map<string, { id: string }>,
): Promise<number> {
  const validDates = Array.from(
    new Set(dates.map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  )
    .sort()
    .slice(0, 62);

  if (validDates.length === 0) {
    throw new Error('กรุณาเลือกวันที่ที่ต้องการปิดรับนัดหมายอย่างน้อย 1 วัน');
  }

  const cleanedReason = clampString(reason, 120);
  const batch = writeBatch(db);

  for (const dateISO of validDates) {
    const existing = existingByDate.get(dateISO);
    if (existing) {
      batch.update(doc(db, 'closedAppointmentDates', existing.id), {
        reason: cleanedReason,
        updatedAt: serverTimestamp(),
      });
    } else {
      const docId = buildClosedDateDocId(uid, dateISO);
      batch.set(doc(db, 'closedAppointmentDates', docId), {
        ownerId: uid,
        date: dateISO,
        reason: cleanedReason,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    return validDates.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'closedAppointmentDates');
  }
}

export async function reopenAppointmentDate(closedDateId: string): Promise<void> {
  const path = `closedAppointmentDates/${closedDateId}`;
  try {
    await deleteDoc(doc(db, 'closedAppointmentDates', closedDateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function checkInAppointmentToVisit(
  uid: string,
  appt: AppointmentRecord,
  feeAmount: number,
  diagnosis: string,
): Promise<string> {
  const visitId = sanitizeId('visit');
  const batch = writeBatch(db);

  const visitData: VisitInput = {
    hn: appt.hn,
    patientName: appt.patientName,
    phone: appt.phone,
    visitDate: appt.appointmentDate,
    visitTime: appt.appointmentTime,
    coverageType: appt.coverageType,
    procedures: appt.procedures,
    diagnosis: clampString(diagnosis, FIELD_LIMITS.diagnosisMax),
    practitioner: appt.practitioner,
    feeAmount,
    status: 'waiting',
    source: 'appointment',
    hisDepartment: 'คลินิกแพทย์แผนไทย (นัดหมาย)',
    notes: appt.notes,
  };

  const check = validateAndSanitizeVisit(visitData);
  if (!check.valid || !check.sanitized) {
    throw new Error(check.error || 'ไม่สามารถส่งเข้าคิวรับบริการได้');
  }

  batch.set(doc(db, 'visits', visitId), {
    ownerId: uid,
    ...check.sanitized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'appointments', appt.id), {
    status: 'arrived',
    linkedVisitId: visitId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return visitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `appointments/${appt.id}`);
  }
}

export async function importHisRowsBatch(
  uid: string,
  sourceName: string,
  totalRows: number,
  ttmMatchedRows: number,
  skippedDuplicates: number,
  selectedRows: RawHisRow[],
): Promise<number> {
  const batch = writeBatch(db);
  let validCount = 0;

  for (const row of selectedRows) {
    const check = validateAndSanitizeVisit({
      hn: row.hn,
      patientName: row.patientName,
      phone: row.phone,
      visitDate: row.visitDate,
      visitTime: row.visitTime,
      coverageType: row.coverageType,
      procedures: row.procedures,
      diagnosis: row.diagnosis,
      practitioner: row.practitioner,
      feeAmount: row.feeAmount,
      status: 'completed',
      source: 'his_import',
      hisDepartment: row.department,
      notes: `ดึงจากระบบผู้ป่วยปกติ (${row.matchReason})`,
    });
    if (!check.valid || !check.sanitized) continue;

    const visitId = sanitizeId('his');
    batch.set(doc(db, 'visits', visitId), {
      ownerId: uid,
      ...check.sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    validCount += 1;
  }

  const logId = sanitizeId('log');
  batch.set(doc(db, 'hisImportLogs', logId), {
    ownerId: uid,
    sourceName: clampString(sourceName || 'HIS_Import', FIELD_LIMITS.sourceNameMax),
    totalRows: Math.min(100000, Math.max(0, totalRows)),
    ttmMatchedRows: Math.min(100000, Math.max(0, ttmMatchedRows)),
    importedCount: validCount,
    skippedDuplicates: Math.min(100000, Math.max(0, skippedDuplicates)),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return validCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'visits');
  }
}

export async function saveClinicSettings(
  uid: string,
  hasExistingDoc: boolean,
  updates: {
    clinicName: string;
    defaultPractitioner: string;
    departmentKeywords: string[];
    seededSampleData: boolean;
  },
): Promise<void> {
  const clinicName = clampString(updates.clinicName, FIELD_LIMITS.clinicNameMax) || 'LAZY แพทย์แผนไทย';
  const defaultPractitioner =
    clampString(updates.defaultPractitioner, FIELD_LIMITS.practitionerMax) || DEFAULT_TTM_PRACTITIONER;
  const cleanedKeywords = Array.from(
    new Set(updates.departmentKeywords.map((k) => k.trim()).filter(Boolean)),
  ).slice(0, FIELD_LIMITS.keywordsMax);
  const departmentKeywords = cleanedKeywords.length > 0 ? cleanedKeywords : DEFAULT_HIS_KEYWORDS;

  const path = `clinicSettings/${uid}`;
  try {
    if (!hasExistingDoc) {
      await setDoc(doc(db, 'clinicSettings', uid), {
        ownerId: uid,
        clinicName,
        defaultPractitioner,
        departmentKeywords,
        seededSampleData: updates.seededSampleData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'clinicSettings', uid), {
        clinicName,
        defaultPractitioner,
        departmentKeywords,
        seededSampleData: updates.seededSampleData,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSampleClinicData(
  uid: string,
  settings: ClinicSettings | null,
): Promise<void> {
  const today = getTodayISO();
  const batch = writeBatch(db);

  const sampleVisits: VisitInput[] = [
    {
      hn: 'HN-690101',
      patientName: 'นางสุภาพร วงศ์สุวรรณ',
      phone: '081-452-8891',
      visitDate: today,
      visitTime: '08:30',
      coverageType: 'UC',
      procedures: ['MASSAGE', 'COMPRESS'],
      diagnosis: 'U77.1 ลมปลายปัตคาดสัญญาณหลังและบ่าไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'อาการตึงบ่าลดลง นัดติดตามอาการใน 1 สัปดาห์',
    },
    {
      hn: 'HN-690102',
      patientName: 'นายสมชาย ศรีเจริญ',
      phone: '089-231-7740',
      visitDate: today,
      visitTime: '09:15',
      coverageType: 'CSMBS',
      procedures: ['POULTICE', 'HERBAL_MED'],
      diagnosis: 'U61.1 ลมจับโปงเข่า (ข้อเข่าเสื่อมระยะต้น)',
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      feeAmount: 280,
      status: 'in_progress',
      source: 'his_import',
      hisDepartment: 'คลินิกแพทย์แผนไทย (014)',
      notes: 'พอกยาสมุนไพรเข่าขวา 30 นาที และรับยาเถาวัลย์เปรียง',
    },
    {
      hn: 'HN-690103',
      patientName: 'นางสาวอรอนงค์ ใจมั่น',
      phone: '094-662-1183',
      visitDate: today,
      visitTime: '10:00',
      coverageType: 'SSS',
      procedures: ['POSTPARTUM', 'STEAM'],
      diagnosis: 'Z39.2 ดูแลฟื้นฟูมารดาหลังคลอดครบ 14 วัน',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 570,
      status: 'waiting',
      source: 'appointment',
      hisDepartment: 'คลินิกแพทย์แผนไทย (นัดหมาย)',
      notes: 'โปรแกรมทับหม้อเกลือครั้งที่ 2 จาก 5 ครั้ง',
    },
    {
      hn: 'HN-690104',
      patientName: 'นายประสิทธิ์ ใจสะอาด',
      phone: '086-709-3312',
      visitDate: shiftDateISO(today, -1),
      visitTime: '09:30',
      coverageType: 'LGO',
      procedures: ['MASSAGE', 'แช่เท้าสมุนไพร'],
      diagnosis: 'U56.1 อาการชาปลายมือปลายเท้า',
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'แช่เท้าสมุนไพรอุ่นและนวดกระตุ้นการไหลเวียนโลหิต',
    },
    {
      hn: 'HN-690105',
      patientName: 'นางจันทร์เพ็ญ มณีรัตน์',
      phone: '082-910-4456',
      visitDate: shiftDateISO(today, -2),
      visitTime: '11:00',
      coverageType: 'UC',
      procedures: ['HERBAL_MED', 'สุมยาสมุนไพร'],
      diagnosis: 'U65.2 ท้องอืดแน่นเฟ้อ ธาตุไฟหย่อน',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 300,
      status: 'completed',
      source: 'his_import',
      hisDepartment: 'คลินิกแผนไทย (014)',
      notes: 'เผายาหน้าท้องและจ่ายยาธาตุบรรจบ',
    },
    {
      hn: 'HN-690106',
      patientName: 'นางสาวธิดารัตน์ แก้วใส',
      phone: '090-518-2204',
      visitDate: shiftDateISO(today, -4),
      visitTime: '13:30',
      coverageType: 'SELF_PAY',
      procedures: ['MASSAGE', 'COMPRESS', 'STEAM'],
      diagnosis: 'M79.1 ออฟฟิศซินโดรม ปวดตึงคอ บ่า ไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 520,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'แนะนำท่าฤๅษีดัดตนบริหารต้นคอที่บ้าน',
    },
    {
      hn: 'HN-690101',
      patientName: 'นางสุภาพร วงศ์สุวรรณ',
      phone: '081-452-8891',
      visitDate: shiftDateISO(today, -7),
      visitTime: '08:45',
      coverageType: 'UC',
      procedures: ['MASSAGE', 'COMPRESS'],
      diagnosis: 'U77.1 ลมปลายปัตคาดสัญญาณหลังและบ่าไหล่',
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      feeAmount: 400,
      status: 'completed',
      source: 'manual',
      hisDepartment: 'คลินิกแพทย์แผนไทย',
      notes: 'มารับบริการครั้งแรก แนะนำทำต่อเนื่องสัปดาห์ละ 1 ครั้ง',
    },
  ];

  for (const v of sampleVisits) {
    const id = sanitizeId('samplev');
    batch.set(doc(db, 'visits', id), {
      ownerId: uid,
      ...v,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleAppointments: AppointmentInput[] = [
    {
      hn: 'HN-690108',
      patientName: 'นายวีระชัย รุ่งเรือง',
      phone: '085-443-9921',
      appointmentDate: today,
      appointmentTime: '13:30',
      coverageType: 'CSMBS',
      procedures: ['MASSAGE', 'COMPRESS'],
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      status: 'confirmed',
      notes: 'ผู้ป่วยโทรยืนยันเวลานัดแล้ว',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690109',
      patientName: 'นางวรรณา สุขสวัสดิ์',
      phone: '087-120-6654',
      appointmentDate: shiftDateISO(today, 1),
      appointmentTime: '09:00',
      coverageType: 'UC',
      procedures: ['POULTICE', 'HERBAL_MED'],
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      status: 'scheduled',
      notes: 'นัดพอกเข่าครั้งที่ 3',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690103',
      patientName: 'นางสาวอรอนงค์ ใจมั่น',
      phone: '094-662-1183',
      appointmentDate: shiftDateISO(today, 2),
      appointmentTime: '10:00',
      coverageType: 'SSS',
      procedures: ['POSTPARTUM', 'STEAM'],
      practitioner: 'พท.ป. กมลวรรณ สุขใจ',
      status: 'scheduled',
      notes: 'โปรแกรมทับหม้อเกลือครั้งที่ 3 จาก 5 ครั้ง',
      linkedVisitId: '',
    },
    {
      hn: 'HN-690104',
      patientName: 'นายประสิทธิ์ ใจสะอาด',
      phone: '086-709-3312',
      appointmentDate: shiftDateISO(today, -1),
      appointmentTime: '09:30',
      coverageType: 'LGO',
      procedures: ['MASSAGE', 'แช่เท้าสมุนไพร'],
      practitioner: 'พท. ธีรภัทร พงษ์ไพร',
      status: 'arrived',
      notes: 'มารับบริการตามนัดเรียบร้อยแล้ว',
      linkedVisitId: '',
    },
  ];

  for (const a of sampleAppointments) {
    const id = sanitizeId('samplea');
    batch.set(doc(db, 'appointments', id), {
      ownerId: uid,
      ...a,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const settingsRef = doc(db, 'clinicSettings', uid);
  if (!settings) {
    batch.set(settingsRef, {
      ownerId: uid,
      clinicName: 'LAZY แพทย์แผนไทย',
      defaultPractitioner: DEFAULT_TTM_PRACTITIONER,
      departmentKeywords: DEFAULT_HIS_KEYWORDS,
      seededSampleData: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(settingsRef, {
      seededSampleData: true,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'visits');
  }
}

export function getVisitCountByDate(visits: VisitRecord[], dateISO: string): number {
  return visits.filter((v) => v.visitDate === dateISO && v.status !== 'cancelled').length;
}
