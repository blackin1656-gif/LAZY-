import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  Database,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ThemeSwitcher } from './ThemeSwitcher';

interface AuthGateProps {
  isPreviewMode?: boolean;
  onReturnToWorkspace?: () => void;
}

const BRAND_LOGO_URL = '/assets/aistudio/LAZY_______bad81d33.png';
const BOTANICAL_3D_IMG = '/src/assets/images/pranvej_botanical_3d_1797929749004.jpg';
const COMPRESS_3D_IMG = '/src/assets/images/pranvej_compress_3d_1797929750630.jpg';

const DEMO_WEEK = [
  { day: 'อา', num: '22', count: 6, note: 'ปิดรับนัด · วันอาทิตย์' },
  { day: 'จ', num: '23', count: 14, note: 'นวดไทย 8 · ประคบ 6' },
  { day: 'อ', num: '24', count: 18, note: 'นวดไทย 10 · อบไอน้ำ 5 · ประคบ 3' },
  { day: 'พ', num: '25', count: 21, note: 'วันนี้ · คิวเต็ม 5 รอบ (09.30–15.30)' },
  { day: 'พฤ', num: '26', count: 16, note: 'นัดติดตามอาการ 11 ราย' },
  { day: 'ศ', num: '27', count: 19, note: 'คลินิกมารดาหลังคลอด + นวดรักษา' },
  { day: 'ส', num: '28', count: 9, note: 'รอบเช้า 09.30–11.30' },
];

const JAR_CATEGORIES = [
  { id: 'massage', label: 'นวดไทย', count: 12, color: '#68D97A' },
  { id: 'compress', label: 'ประคบสมุนไพร', count: 7, color: '#FFB899' },
  { id: 'steam', label: 'อบไอน้ำ', count: 6, color: '#7CC4FA' },
  { id: 'salt', label: 'ทับหม้อเกลือ', count: 4, color: '#F9C74F' },
  { id: 'herb', label: 'จ่ายยาสมุนไพร', count: 5, color: '#B59EFF' },
];

const BENTO_FEATURES = [
  {
    icon: Database,
    bgVar: 'var(--bento-sky)',
    title: 'ทะเบียนรายวัน & ดึงข้อมูล HIS',
    desc: 'บันทึกผู้รับบริการครบ 6 สิทธิการรักษา พร้อมนำเข้าไฟล์ HOSxP / JHCIS (.xlsx, .csv) คัดกรองเฉพาะแผนกแพทย์แผนไทยและกันรายการซ้ำอัตโนมัติ',
    points: [
      'รองรับบัตรทอง ข้าราชการ ประกันสังคม อปท. และชำระเอง',
      'เพิ่มหัตถการกำหนดเองได้ไม่จำกัด',
    ],
  },
  {
    icon: CalendarDays,
    bgVar: 'var(--bento-amber)',
    title: 'ตารางนัดหมาย & ปิดวันทำการ',
    desc: 'เลือกรอบนัด 09.30 / 10.30 / 13.30 / 14.30 / 15.30 หรือกรอกเวลาเอง พร้อมปิดวันหยุดราชการล่วงหน้าและส่งตัวเข้าคิวได้ในคลิกเดียว',
    points: [
      'ปิดรับนัดรายวันหรือช่วงหลายวันพร้อมระบุเหตุผล',
      'คัดลอกผู้ป่วยเดิมเพื่อนัดติดตามอาการได้ทันที',
    ],
  },
  {
    icon: BarChart3,
    bgVar: 'var(--bento-mint)',
    title: 'รายงานผู้บริหาร & ส่งออก Excel',
    desc: 'สรุปตารางไขว้หัตถการแยกตามสิทธิการรักษา กราฟแนวโน้มรายวัน และโหลสัดส่วนหัตถการ ส่งออก Excel (.xlsx), CSV หรือสั่งพิมพ์ได้ทันที',
    points: [
      'แยกยอดจำนวนครั้งและมูลค่าบริการตามสิทธิอัตโนมัติ',
      'ปรับธีมได้ 6 รูปแบบ ทั้งโหมดสว่างพาสเทลและโหมดมืด',
    ],
  },
];

export function AuthGate({ isPreviewMode = false, onReturnToWorkspace }: AuthGateProps) {
  const [selectedDayIdx, setSelectedDayIdx] = useState(3);
  const [jarSeed, setJarSeed] = useState(0);
  const [activeJarFilter, setActiveJarFilter] = useState<string | null>(null);

  const handlePrimaryAction = () => {
    onReturnToWorkspace?.();
  };

  const activeDay = DEMO_WEEK[selectedDayIdx];

  const jarBubbles = JAR_CATEGORIES.flatMap((cat) =>
    Array.from({ length: Math.min(cat.count, 5) }, (_, idx) => ({
      key: `${cat.id}-${idx}`,
      catId: cat.id,
      color: cat.color,
      size: 26 + ((idx * 7 + jarSeed * 5) % 14),
    })),
  );

  return (
    <div className="min-h-screen soft-pop-canvas text-[var(--ink-primary)] pb-16">
      {/* Floating Soft-Pop Pill Navbar */}
      <div className="sticky top-0 z-30 px-4 sm:px-8 pt-4">
        <header className="max-w-6xl mx-auto h-16 surface-card bg-[var(--surface-card)]/90 backdrop-blur-md rounded-full px-3 sm:px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 pl-1">
            <div className="w-12 h-12 rounded-[15px] bg-white border border-[var(--border-hairline)] flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <img
                src={BRAND_LOGO_URL}
                alt="โลโก้ LAZY แพทย์แผนไทย"
                className="w-full h-full object-contain scale-[1.32]"
              />
            </div>
            <div className="leading-tight">
              <span className="font-display text-lg font-extrabold tracking-[-0.02em] text-[var(--ink-primary)] block">
                LAZY
              </span>
              <span className="text-[11px] font-semibold text-[var(--ink-subtle)] block">
                แพทย์แผนไทย
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1.5 text-sm font-medium text-[var(--ink-muted)]">
            <a
              href="#overview"
              className="px-4 py-2 rounded-full hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors"
            >
              ภาพรวม
            </a>
            <a
              href="#features"
              className="px-4 py-2 rounded-full hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors"
            >
              ระบบงานคลินิก
            </a>
            <a
              href="#themes"
              className="px-4 py-2 rounded-full hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition-colors"
            >
              ชุดสีระบบ
            </a>
          </nav>

          <button
            type="button"
            onClick={handlePrimaryAction}
            className="bento-pill-primary inline-flex items-center gap-1.5 px-5 h-10 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPreviewMode ? (
              <>
                <ArrowLeft className="w-4 h-4" />
                กลับสู่ระบบคลินิก
              </>
            ) : (
              <>
                เข้าสู่ระบบคลินิก
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </header>
      </div>

      {/* Hero + Asymmetric Soft-Pop Pastel Bento Showcase */}
      <main id="overview" className="max-w-6xl mx-auto px-4 sm:px-8 pt-10 sm:pt-14 space-y-14">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Hero Copy */}
          <div className="lg:col-span-5 space-y-6 motion-view-enter">
            <div className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-muted)] shadow-xs">
              <span className="w-7 h-7 rounded-full bg-white border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={BRAND_LOGO_URL}
                  alt="โลโก้ LAZY แพทย์แผนไทย"
                  className="w-full h-full object-contain scale-[1.36]"
                />
              </span>
              <span>LAZY แพทย์แผนไทย · ระบบบริหารคลินิก</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-[var(--ink-primary)] tracking-[-0.035em] leading-[1.12]">
              บริหารคลินิก
              <span className="block text-[var(--accent)]">ให้สดใส เบาใจ</span>
              และแม่นยำทุกวัน
            </h1>

            <p className="text-base text-[var(--ink-muted)] leading-relaxed">
              รวมทะเบียนผู้รับบริการรายวัน ตารางนัดหมาย ปิดวันทำการ นำเข้าข้อมูล HIS / OPD
              และรายงานสถิติประจำเดือนไว้ในพื้นที่เดียวที่ออกแบบให้ใช้งานง่ายและสบายตา
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="bento-pill-primary inline-flex items-center gap-2 px-7 h-12 text-sm font-bold cursor-pointer"
              >
                {isPreviewMode ? (
                  <>
                    <ArrowLeft className="w-4 h-4" />
                    กลับเข้าสู่พื้นที่ทำงาน
                  </>
                ) : (
                  <>
                    เริ่มต้นใช้งานคลินิก
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <a
                href="#features"
                className="tactile-press inline-flex items-center justify-center px-6 h-12 rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors"
              >
                ดูความสามารถระบบ
              </a>
            </div>

            <div className="flex items-center gap-2 text-xs text-[var(--ink-subtle)] pt-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>ใช้งานได้ทันทีไม่ต้องเข้าสู่ระบบ บันทึกข้อมูลบนเบราว์เซอร์และสำรองไฟล์ได้ทุกเมื่อ</span>
            </div>
          </div>

          {/* Right Interactive Soft-Pop Pastel Bento Collage */}
          <div className="lg:col-span-7 grid grid-cols-12 gap-4 motion-stagger-1">
            {/* Lavender Daily Pulse Banner (inspired by Daily Challenge card) */}
            <div className="col-span-12 bento-tile bg-[var(--bento-lavender)] text-[var(--bento-ink)] p-5 sm:p-6 flex items-center justify-between gap-4 overflow-hidden">
              <div className="space-y-2 max-w-[64%]">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/75 dark:bg-black/25 text-[11px] font-bold">
                  ภาพรวมคลินิกวันนี้
                </span>
                <h2 className="font-display text-2xl sm:text-[26px] font-extrabold leading-tight">
                  คิวดูแลแพทย์แผนไทย
                </h2>
                <p className="text-xs sm:text-sm text-[var(--bento-muted)] leading-relaxed">
                  รองรับ 5 รอบเวลาหลัก 09.30–15.30 พร้อมส่งตัวผู้ป่วยนัดเข้าคิวได้ทันที
                </p>
                <div className="pt-1 flex items-center gap-2 text-xs font-bold tabular-nums">
                  <span className="px-3 py-1 rounded-full bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)]">
                    21 รายวันนี้
                  </span>
                  <span className="px-3 py-1 rounded-full bg-white/70 dark:bg-black/20">
                    ซิงค์ HIS อัตโนมัติ
                  </span>
                </div>
              </div>
              <div className="w-28 h-28 sm:w-34 sm:h-34 rounded-[24px] overflow-hidden shrink-0 shadow-md bg-white/60 soft-float">
                <img
                  src={BOTANICAL_3D_IMG}
                  alt="ภาพประกอบสามมิติโกร่งบดสมุนไพรแพทย์แผนไทย"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Interactive 7-Day Week Strip (inspired by Sun 22..Wed 25..Sat 28) */}
            <div className="col-span-12 surface-card rounded-[26px] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--ink-primary)]">
                  ตารางรอบสัปดาห์ (ลองคลิกเปลี่ยนวัน)
                </p>
                <span className="text-[11px] font-medium text-[var(--ink-subtle)] truncate">
                  {activeDay.note}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {DEMO_WEEK.map((d, idx) => {
                  const isActive = idx === selectedDayIdx;
                  return (
                    <button
                      key={d.num}
                      type="button"
                      onClick={() => setSelectedDayIdx(idx)}
                      className={`tactile-press flex flex-col items-center justify-center py-2.5 rounded-[20px] cursor-pointer transition-all ${
                        isActive
                          ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] shadow-md scale-[1.03]'
                          : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:bg-[var(--bento-lavender-soft)]'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-semibold ${
                          isActive ? 'opacity-80' : 'text-[var(--ink-subtle)]'
                        }`}
                      >
                        {d.day}
                      </span>
                      <span className="font-display text-base font-extrabold tabular-nums mt-0.5">
                        {d.num}
                      </span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full mt-1 ${
                          isActive ? 'bg-[var(--bento-mint)]' : 'bg-[var(--accent)]/50'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Warm Amber Plan Card + 3D Herbal Compress */}
            <div className="col-span-12 sm:col-span-6 bento-tile bg-[var(--bento-amber)] text-[var(--bento-ink)] p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/70 dark:bg-black/20 text-[11px] font-bold">
                    นัดหมาย & ปิดวัน
                  </span>
                  <h3 className="font-display text-xl font-extrabold mt-2">ตารางนัดอัจฉริยะ</h3>
                  <p className="text-xs text-[var(--bento-muted)] mt-1 leading-relaxed">
                    ปิดวันหยุดราชการได้ล่วงหน้า ป้องกันลงนัดชน
                  </p>
                </div>
                <div className="w-16 h-16 rounded-[18px] overflow-hidden shrink-0 shadow-xs bg-white/60">
                  <img
                    src={COMPRESS_3D_IMG}
                    alt="ภาพประกอบสามมิติลูกประคบสมุนไพร"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-black/10 dark:border-white/10 text-xs font-bold tabular-nums">
                <span>คิวที่เลือก</span>
                <span>{activeDay.count} ราย</span>
              </div>
            </div>

            {/* Interactive "My Clinic Jar" Bubble Card (inspired by MY JAR in Image 1) */}
            <div className="col-span-12 sm:col-span-6 surface-card rounded-[26px] p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-lg font-extrabold text-[var(--ink-primary)]">
                    โหลหัตถการสัปดาห์นี้
                  </p>
                  <p className="text-[11px] text-[var(--ink-subtle)]">34 หัตถการแยกตามสี</p>
                </div>
                <button
                  type="button"
                  onClick={() => setJarSeed((s) => s + 1)}
                  className="tactile-press inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--bento-cloud)] hover:bg-[var(--border-subtle)] text-[11px] font-bold text-[var(--ink-primary)] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  เขย่าโหล
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {JAR_CATEGORIES.map((cat) => {
                  const selected = activeJarFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveJarFilter(selected ? null : cat.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)]'
                          : 'bg-[var(--bento-cloud)] text-[var(--ink-primary)] hover:opacity-85'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span>{cat.label}</span>
                      <span className="tabular-nums opacity-75">{cat.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-end justify-center gap-1.5 pt-2 min-h-[76px]">
                {jarBubbles.map((b) => {
                  const dimmed = activeJarFilter !== null && activeJarFilter !== b.catId;
                  return (
                    <span
                      key={b.key}
                      className="rounded-full transition-all duration-300 shadow-xs"
                      style={{
                        width: `${b.size}px`,
                        height: `${b.size}px`,
                        backgroundColor: b.color,
                        opacity: dimmed ? 0.2 : 1,
                        transform: dimmed ? 'scale(0.84)' : 'scale(1)',
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Feature Pastel Bento Grid */}
        <section id="features" className="space-y-6 motion-stagger-2">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--ink-primary)]">
              ครบทุกงานคลินิกในสไตล์ที่อ่านง่ายสบายตา
            </h2>
            <p className="text-sm sm:text-base text-[var(--ink-muted)]">
              แบ่งสัดส่วนข้อมูลชัดเจนด้วยการ์ดสีพาสเทลความคมชัดสูง ช่วยให้ทีมแพทย์และผู้บริหารทำงานได้ไวขึ้น
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {BENTO_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="bento-tile p-6 flex flex-col justify-between gap-5 text-[var(--bento-ink)]"
                  style={{ backgroundColor: feat.bgVar }}
                >
                  <div className="space-y-3">
                    <div className="w-12 h-12 rounded-[16px] bg-white/80 dark:bg-black/25 flex items-center justify-center shadow-xs">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display text-xl font-extrabold leading-snug">
                      {feat.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--bento-muted)] leading-relaxed">
                      {feat.desc}
                    </p>
                  </div>

                  <ul className="space-y-2 pt-3 border-t border-black/10 dark:border-white/10 text-xs font-medium">
                    {feat.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-[var(--bento-pill-bg)] text-[var(--bento-pill-fg)] flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        {/* Theme Preview & Closing CTA */}
        <section
          id="themes"
          className="surface-card rounded-[30px] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center motion-stagger-3"
        >
          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--ink-primary)]">
              เลือกโทนสีที่ชอบได้ทั้ง 6 รูปแบบ
            </h2>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
              เริ่มต้นด้วยโทนซอฟต์พาสเทลสว่างสดใส หรือสลับเป็นโทนฟ้าเวชกรรม เขียวสมุนไพร ส้มสมุนไพร และโหมดมืดถนอมสายตาได้ทุกเมื่อ
            </p>
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="bento-pill-primary inline-flex items-center gap-2 px-6 h-11 text-sm font-bold cursor-pointer"
            >
              {isPreviewMode ? 'กลับสู่พื้นที่ทำงานคลินิก' : 'เข้าสู่ระบบคลินิกทันที'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className="lg:col-span-7">
            <ThemeSwitcher variant="grid" />
          </div>
        </section>
      </main>
    </div>
  );
}
