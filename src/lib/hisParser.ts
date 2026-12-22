import * as XLSX from 'xlsx';
import type { CoverageType, ProcedureCode, RawHisRow, VisitRecord } from '../types/clinic';
import { PROCEDURE_OPTIONS } from '../types/clinic';
import { getTodayISO } from './dateUtils';

const TTM_PROCEDURE_KEYWORDS: { code: ProcedureCode; keywords: string[] }[] = [
  { code: 'MASSAGE', keywords: ['9007810', 'นวด', 'massage', 'นวดไทย', 'กดจุด'] },
  { code: 'COMPRESS', keywords: ['9007811', 'ประคบ', 'ลูกประคบ', 'compress'] },
  { code: 'STEAM', keywords: ['9007812', 'อบสมุนไพร', 'อบไอน้ำ', 'steam'] },
  { code: 'POSTPARTUM', keywords: ['9007813', 'ทับหม้อเกลือ', 'หลังคลอด', 'อยู่ไฟ', 'postpartum'] },
  { code: 'POULTICE', keywords: ['9007814', 'พอกยา', 'พอกเข่า', 'พอกตา', 'poultice'] },
  { code: 'HERBAL_MED', keywords: ['9007800', 'ยาสมุนไพร', 'จ่ายยาแผนไทย', 'ตรวจแผนไทย', 'herbal'] },
  { code: 'เผายาสมุนไพร', keywords: ['9007815', 'เผายา', 'moxibustion'] },
  { code: 'แช่เท้าสมุนไพร', keywords: ['9007816', 'กักน้ำมัน', 'แช่เท้า', 'แช่มือ'] },
  { code: 'บ่งต้อ', keywords: ['บ่งต้อ'] },
  { code: 'สุมยาสมุนไพร', keywords: ['สุมยา'] },
];

export function detectCoverageType(raw: string): CoverageType {
  const s = raw.toLowerCase();
  if (s.includes('บัตรทอง') || s.includes('สปสช') || s.includes('ucs') || s === 'uc' || s.includes('30 บาท')) {
    return 'UC';
  }
  if (s.includes('ข้าราชการ') || s.includes('จ่ายตรง') || s.includes('csmbs') || s.includes('รัฐวิสาหกิจ')) {
    return 'CSMBS';
  }
  if (s.includes('ประกันสังคม') || s.includes('sss') || s.includes('ปกส')) {
    return 'SSS';
  }
  if (s.includes('อปท') || s.includes('ท้องถิ่น') || s.includes('lgo')) {
    return 'LGO';
  }
  if (s.includes('ชำระเอง') || s.includes('ชำระเงินเอง') || s.includes('เงินสด') || s.includes('self')) {
    return 'SELF_PAY';
  }
  return 'OTHER';
}

export function detectProcedures(raw: string): { procedures: ProcedureCode[]; matchedByProc: boolean } {
  const s = raw.toLowerCase();
  const matched: ProcedureCode[] = [];
  for (const item of TTM_PROCEDURE_KEYWORDS) {
    if (item.keywords.some((kw) => s.includes(kw.toLowerCase()))) {
      matched.push(item.code);
    }
  }
  if (matched.length > 0) {
    return { procedures: matched.slice(0, 10), matchedByProc: true };
  }
  return { procedures: ['HERBAL_MED'], matchedByProc: false };
}

function normalizeDate(raw: unknown): string {
  if (raw == null || raw === '') return getTodayISO();

  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const year = parsed.y > 2400 ? parsed.y - 543 : parsed.y;
      return `${year}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    let year = Number(isoMatch[1]);
    if (year > 2400) year -= 543;
    return `${year}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    let year = Number(dmyMatch[3]);
    if (year > 2400) year -= 543;
    return `${year}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  return getTodayISO();
}

function normalizeTime(raw: unknown): string {
  if (raw == null || raw === '') return '09:00';
  if (typeof raw === 'number' && raw >= 0 && raw < 1) {
    const totalMinutes = Math.round(raw * 24 * 60);
    const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  const str = String(raw).trim();
  const match = str.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }
  return '09:00';
}

function normalizeHeaderKey(key: string): string {
  return key.replace(/\s+/g, '').trim().toLowerCase();
}

function findColumnValue(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const target = candidate.trim().toLowerCase();
    const exact = keys.find((k) => k.trim().toLowerCase() === target);
    if (exact && row[exact] !== undefined && String(row[exact]).trim() !== '') {
      return row[exact];
    }
  }
  for (const candidate of candidates) {
    const targetCompact = normalizeHeaderKey(candidate);
    const exactCompact = keys.find((k) => normalizeHeaderKey(k) === targetCompact);
    if (exactCompact && row[exactCompact] !== undefined && String(row[exactCompact]).trim() !== '') {
      return row[exactCompact];
    }
  }
  for (const candidate of candidates) {
    const targetCompact = normalizeHeaderKey(candidate);
    const partial = keys.find((k) => normalizeHeaderKey(k).includes(targetCompact));
    if (partial && row[partial] !== undefined && String(row[partial]).trim() !== '') {
      return row[partial];
    }
  }
  return '';
}

function parseFeeAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.round(raw * 100) / 100;
  }
  const cleaned = String(raw)
    .replace(/[,฿\s]/g, '')
    .replace(/บาท|thb/gi, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

function computeDefaultFee(procedures: ProcedureCode[]): number {
  return procedures.reduce((sum, code) => {
    const found = PROCEDURE_OPTIONS.find((p) => p.code === code);
    return sum + (found?.defaultFee ?? 0);
  }, 0);
}

export type HisMatchMode = 'or' | 'and';

export function classifyHisRecords(
  rawObjects: Record<string, unknown>[],
  departmentKeywords: string[],
  existingVisits: VisitRecord[],
  defaultPractitioner: string,
  practitionerKeyword = '',
  matchMode: HisMatchMode = 'or',
): RawHisRow[] {
  const existingKeys = new Set(
    existingVisits
      .filter((v) => v.status !== 'cancelled')
      .map((v) => `${v.visitDate}|${v.hn.trim().toLowerCase()}`),
  );

  const normalizedKeywords = departmentKeywords
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  const normalizedPractitionerKeywords = practitionerKeyword
    .split(/[,/|\n]+/)
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  return rawObjects
    .map((obj, idx) => {
      const hn = String(
        findColumnValue(obj, ['hn', 'เลขประจำตัว', 'รหัสผู้ป่วย', 'patient_id', 'patient id']),
      ).trim();
      const patientName = String(
        findColumnValue(obj, [
          'patient_name',
          'patientname',
          'ชื่อ-สกุล',
          'ชื่อ-นามสกุล',
          'ชื่อผู้ป่วย',
          'ชื่อ',
          'name',
          'ptname',
        ]),
      ).trim();

      if (!hn && !patientName) return null;

      const phone = String(
        findColumnValue(obj, ['phone', 'tel', 'เบอร์โทร', 'โทรศัพท์', 'เบอร์ติดต่อ', 'mobile']),
      ).trim();
      const visitDate = normalizeDate(
        findColumnValue(obj, ['visit_date', 'vstdate', 'date', 'วันที่', 'วันที่รับบริการ']),
      );
      const visitTime = normalizeTime(
        findColumnValue(obj, ['visit_time', 'vsttime', 'time', 'เวลา', 'เวลารับบริการ']),
      );
      const department = String(
        findColumnValue(obj, [
          'จุดส่งตรวจ',
          'จุดตรวจ',
          'จุดบริการ',
          'จุดซักประวัติ',
          'department',
          'clinic',
          'แผนก',
          'คลินิก',
          'ห้องตรวจ',
          'spclty',
          'dep',
        ]),
      ).trim();
      const coverageRaw = String(
        findColumnValue(obj, ['coverage', 'pttype', 'สิทธิ', 'สิทธิการรักษา', 'ประเภทสิทธิ', 'inscl']),
      ).trim();
      const procedureRaw = String(
        findColumnValue(obj, [
          'procedure',
          'procedures',
          'หัตถการ',
          'รหัสหัตถการ',
          'รายการรักษา',
          'service',
        ]),
      ).trim();
      const diagnosis = String(
        findColumnValue(obj, ['diagnosis', 'icd10', 'อาการ', 'วินิจฉัย', 'รหัสโรค', 'pdx']),
      ).trim();
      const rawPractitioner = String(
        findColumnValue(obj, [
          'ผู้ตรวจ',
          'แพทย์ผู้ตรวจ',
          'แพทย์แผนไทย',
          'ผู้ให้บริการ',
          'practitioner',
          'doctor',
          'แพทย์',
        ]),
      ).trim();
      const practitioner = rawPractitioner || defaultPractitioner;
      const feeRaw = findColumnValue(obj, [
        'ค่าใช้จ่ายทั้งหมด',
        'รวมค่าใช้จ่ายทั้งหมด',
        'รวมค่าใช้จ่าย',
        'ค่าใช้จ่ายรวม',
        'ค่าใช้จ่าย',
        'ค่าบริการทั้งหมด',
        'ค่าบริการ',
        'ค่ารักษาทั้งหมด',
        'ค่ารักษา',
        'ยอดรวม',
        'รวมเงิน',
        'total_cost',
        'total_fee',
        'total_amount',
        'total',
        'income',
        'fee_amount',
        'fee',
        'amount',
      ]);

      const coverageType = detectCoverageType(coverageRaw);
      const { procedures, matchedByProc } = detectProcedures(procedureRaw);

      const deptLower = department.toLowerCase();
      const practLower = rawPractitioner.toLowerCase();

      const matchedDept = Boolean(normalizedKeywords.find((kw) => deptLower.includes(kw)));
      const matchedPractitioner =
        normalizedPractitionerKeywords.length > 0 &&
        normalizedPractitionerKeywords.some((kw) => practLower.includes(kw));
      const matchedIcdTm = /\bU[5-7]\d(\.\d+)?\b/i.test(diagnosis);

      let isTtmMatched = false;
      let matchReason = `จุดส่งตรวจ: ${department || 'ไม่ระบุ'}${rawPractitioner ? ` · ผู้ตรวจ: ${rawPractitioner}` : ''}`;

      if (matchMode === 'and') {
        const practConditionMet =
          normalizedPractitionerKeywords.length === 0 || matchedPractitioner;
        if (matchedDept && practConditionMet) {
          isTtmMatched = true;
          matchReason =
            normalizedPractitionerKeywords.length > 0
              ? `ตรงจุดส่งตรวจ "${department}" และ ผู้ตรวจ "${rawPractitioner}"`
              : `ตรงจุดส่งตรวจ "${department}"`;
        }
      } else {
        if (matchedDept && matchedPractitioner) {
          isTtmMatched = true;
          matchReason = `ตรงจุดส่งตรวจ "${department}" และ ผู้ตรวจ "${rawPractitioner}"`;
        } else if (matchedDept) {
          isTtmMatched = true;
          matchReason = `ตรงจุดส่งตรวจ "${department}"`;
        } else if (matchedPractitioner) {
          isTtmMatched = true;
          matchReason = `ตรงผู้ตรวจ "${rawPractitioner}"`;
        } else if (matchedByProc) {
          isTtmMatched = true;
          matchReason = `ตรงรหัส/หัตถการแพทย์แผนไทย`;
        } else if (matchedIcdTm) {
          isTtmMatched = true;
          matchReason = `ตรงรหัสโรคแพทย์แผนไทย (ICD-10-TM)`;
        }
      }

      const parsedFee = parseFeeAmount(feeRaw);
      const feeAmount = parsedFee !== null ? parsedFee : computeDefaultFee(procedures);

      const finalHn = hn || `HN-TMP${idx + 1}`;
      const isDuplicate = existingKeys.has(`${visitDate}|${finalHn.toLowerCase()}`);

      return {
        rowId: `his_${idx}_${finalHn}`,
        hn: finalHn,
        patientName: patientName || 'ไม่ระบุชื่อ',
        phone,
        visitDate,
        visitTime,
        department: department || 'ไม่ระบุจุดส่งตรวจ',
        coverageRaw: coverageRaw || 'ไม่ระบุ',
        coverageType,
        procedureRaw: procedureRaw || 'ตรวจวินิจฉัยและจ่ายยาสมุนไพร',
        procedures,
        diagnosis,
        practitioner,
        feeAmount,
        isTtmMatched,
        matchReason,
        isDuplicate,
      } satisfies RawHisRow;
    })
    .filter((item): item is RawHisRow => item !== null);
}

export async function parseHisFile(
  file: File,
  departmentKeywords: string[],
  existingVisits: VisitRecord[],
  defaultPractitioner: string,
  practitionerKeyword = '',
  matchMode: HisMatchMode = 'or',
): Promise<{ rawObjects: Record<string, unknown>[]; classified: RawHisRow[] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return { rawObjects: [], classified: [] };
  const worksheet = workbook.Sheets[firstSheet];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  const classified = classifyHisRecords(
    rawObjects,
    departmentKeywords,
    existingVisits,
    defaultPractitioner,
    practitionerKeyword,
    matchMode,
  );
  return { rawObjects, classified };
}

export function buildSampleGeneralOpdObjects(dateStr: string): Record<string, unknown>[] {
  return [
    {
      HN: 'HN-690201',
      'ชื่อ-นามสกุล': 'นางสมศรี รักษ์สมุนไพร',
      เบอร์โทร: '089-412-8831',
      วันที่: dateStr,
      เวลา: '08:45',
      จุดส่งตรวจ: 'แพทย์แผนไทย',
      สิทธิการรักษา: 'สิทธิบัตรทอง (สปสช.)',
      หัตถการ: '9007810 นวดไทยเพื่อการรักษา, 9007811 ประคบสมุนไพร',
      วินิจฉัย: 'U77.1 ลมปลายปัตคาดสัญญาณหลังและบ่า',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 400,
    },
    {
      HN: 'HN-690202',
      'ชื่อ-นามสกุล': 'นายวิชัย วัฒนากูล',
      เบอร์โทร: '081-776-2290',
      วันที่: dateStr,
      เวลา: '09:05',
      จุดส่งตรวจ: 'ตรวจโรคทั่วไป (OPD)',
      สิทธิการรักษา: 'สิทธิประกันสังคม',
      หัตถการ: 'ตรวจวัดความดันและรับยาเบาหวาน',
      วินิจฉัย: 'E11.9 เบาหวานชนิดที่ 2',
      ผู้ตรวจ: 'นพ. ธนพล จันทร์เพ็ญ',
      ค่าใช้จ่ายทั้งหมด: 320,
    },
    {
      HN: 'HN-690203',
      'ชื่อ-นามสกุล': 'นางสาวพิมพ์ชนก แสงอรุณ',
      เบอร์โทร: '092-541-1098',
      วันที่: dateStr,
      เวลา: '09:30',
      จุดส่งตรวจ: 'แพทย์แผนไทย',
      สิทธิการรักษา: 'สิทธิข้าราชการ (เบิกจ่ายตรง)',
      หัตถการ: '9007813 ทับหม้อเกลือ ดูแลมารดาหลังคลอด',
      วินิจฉัย: 'Z39.2 ตรวจติดตามมารดาหลังคลอด',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 450,
    },
    {
      HN: 'HN-690204',
      'ชื่อ-นามสกุล': 'ด.ช. ภาคิน เจริญสุข',
      เบอร์โทร: '084-301-9945',
      วันที่: dateStr,
      เวลา: '09:40',
      จุดส่งตรวจ: 'ทันตกรรม',
      สิทธิการรักษา: 'สิทธิบัตรทอง (สปสช.)',
      หัตถการ: 'ขูดหินปูนและเคลือบฟลูออไรด์',
      วินิจฉัย: 'K05.1 เหงือกอักเสบ',
      ผู้ตรวจ: 'ทพญ. ณัฐธิดา ศรีสวัสดิ์',
      ค่าใช้จ่ายทั้งหมด: 350,
    },
    {
      HN: 'HN-690205',
      'ชื่อ-นามสกุล': 'นายประเสริฐ บุญส่ง',
      เบอร์โทร: '086-990-4152',
      วันที่: dateStr,
      เวลา: '10:15',
      จุดส่งตรวจ: 'แพทย์แผนไทย',
      สิทธิการรักษา: 'สิทธิ อปท. (ท้องถิ่น)',
      หัตถการ: '9007814 พอกยาสมุนไพรเข่า, 9007800 จ่ายยาสมุนไพร',
      วินิจฉัย: 'U61.1 ลมจับโปงเข่า (ข้อเข่าเสื่อม)',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 280,
    },
    {
      HN: 'HN-690206',
      'ชื่อ-นามสกุล': 'นางมาลี ทองคำ',
      เบอร์โทร: '080-611-3348',
      วันที่: dateStr,
      เวลา: '10:30',
      จุดส่งตรวจ: 'ห้องฉุกเฉิน (ER)',
      สิทธิการรักษา: 'สิทธิบัตรทอง (สปสช.)',
      หัตถการ: 'ทำแผลสดและฉีดวัคซีนบาดทะยัก',
      วินิจฉัย: 'S61.0 แผลเปิดนิ้วมือ',
      ผู้ตรวจ: 'พญ. สุดารัตน์ อินทร์แก้ว',
      ค่าใช้จ่ายทั้งหมด: 520,
    },
    {
      HN: 'HN-690207',
      'ชื่อ-นามสกุล': 'นายสุรศักดิ์ กิตติพงศ์',
      เบอร์โทร: '095-820-7741',
      วันที่: dateStr,
      เวลา: '11:00',
      จุดส่งตรวจ: 'แพทย์แผนไทย',
      สิทธิการรักษา: 'สิทธิประกันสังคม',
      หัตถการ: '9007810 นวดไทยเพื่อการรักษา, 9007812 อบไอน้ำสมุนไพร',
      วินิจฉัย: 'M54.5 ปวดหลังส่วนล่างเรื้อรัง',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 370,
    },
    {
      HN: 'HN-690208',
      'ชื่อ-นามสกุล': 'นางสาวณิชาภา ดวงแก้ว',
      เบอร์โทร: '088-234-6612',
      วันที่: dateStr,
      เวลา: '13:15',
      จุดส่งตรวจ: 'ตรวจโรคทั่วไป (OPD)',
      สิทธิการรักษา: 'ชำระเงินเอง',
      หัตถการ: '9007816 แช่เท้าสมุนไพร และพอกยาสมุนไพร',
      วินิจฉัย: 'U56.1 อาการชาปลายเท้า',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 330,
    },
    {
      HN: 'HN-690209',
      'ชื่อ-นามสกุล': 'นางวิไลพร ภูมิภักดิ์',
      เบอร์โทร: '083-509-1287',
      วันที่: dateStr,
      เวลา: '14:00',
      จุดส่งตรวจ: 'คลินิกโรคเรื้อรัง (NCD)',
      สิทธิการรักษา: 'สิทธิข้าราชการ',
      หัตถการ: 'ตรวจติดตามความดันโลหิต',
      วินิจฉัย: 'I10 ความดันโลหิตสูง',
      ผู้ตรวจ: 'นพ. เกรียงไกร เลิศวิทย์',
      ค่าใช้จ่ายทั้งหมด: 400,
    },
    {
      HN: 'HN-690210',
      'ชื่อ-นามสกุล': 'นายบุญมี ศรีสุวรรณ',
      เบอร์โทร: '091-114-5093',
      วันที่: dateStr,
      เวลา: '14:30',
      จุดส่งตรวจ: 'แพทย์แผนไทย',
      สิทธิการรักษา: 'สิทธิบัตรทอง (สปสช.)',
      หัตถการ: '9007815 เผายาสมุนไพร, 9007800 จ่ายยาสมุนไพร',
      วินิจฉัย: 'U65.2 ท้องอืดแน่นเฟ้อ ธาตุไฟหย่อน',
      ผู้ตรวจ: 'ขวัญจุฑา พุดซ้อน',
      ค่าใช้จ่ายทั้งหมด: 300,
    },
  ];
}
