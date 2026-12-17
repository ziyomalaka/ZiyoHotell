import { addDays, parseDate, todayISO } from './datetime';

/** Sanani Toshkent kalendar kuniga keltiradi: hisob soatga emas, to‘lov kuniga bog‘lanadi. */
function asDay(value: Date) {
  return parseDate(todayISO(value));
}

/** Oylik yashash: kuniga 25 000, 30 kun = 1 oy. */
export const MONTHLY_DAY_PRICE = 25000;

/** Kunlik yashash: kuniga 50 000. */
export const DAILY_STAY_PRICE = 50000;

/**
 * Yashash turlari. MIGRANT — narx jadvali yo'q: summa ham, kunlar soni ham xodim tomonidan kiritiladi.
 */
export const STAY_TYPES = ['DAILY', 'MONTHLY', 'MIGRANT'] as const;
export type StayType = (typeof STAY_TYPES)[number];

/** 30 kun = 1 oy. */
export const DAYS_PER_MONTH = 30;

/** Yangi xonalar oylik narxi = 25 000 × 30. */
export const DEFAULT_MONTHLY_PRICE = MONTHLY_DAY_PRICE * DAYS_PER_MONTH;

/**
 * Narxi o‘rinlar soniga qarab qo‘yiladigan sektorlar uchun oylik narx: "N kishilikkacha".
 * 2 kishilik — 1 200 000, 4 — 950 000, 6 — 900 000, 8 — 850 000, 9 va undan ko‘p (14 ham) — 750 000.
 */
export const CAPACITY_PRICE_TIERS = [
  { upTo: 2, price: 1_200_000 },
  { upTo: 4, price: 950_000 },
  { upTo: 6, price: 900_000 },
  { upTo: 8, price: 850_000 },
] as const;
export const CAPACITY_PRICE_LARGE = 750_000;

export function capacityMonthlyPrice(capacity: number) {
  return CAPACITY_PRICE_TIERS.find((t) => capacity <= t.upTo)?.price ?? CAPACITY_PRICE_LARGE;
}

/** Xona kunlik narxi (kunlik yashash). */
export const DEFAULT_DAILY_PRICE = DAILY_STAY_PRICE;

/** To'lov muddati shu kun qolganda eslatma boshlanadi. */
export const REMIND_BEFORE_DAYS = 3;

/** Eslatmalar har kuni Toshkent vaqti bilan shu soatda yoziladi. */
export const REMIND_AT_HOUR = 11;

/** To‘lov usullari. MIXED = 50/50: yarmi naqd, yarmi karta. BANK/OTHER eski yozuvlar uchun qoldirilgan. */
export const PAYMENT_METHODS = ['CASH', 'CARD', 'TERMINAL', 'MIXED', 'BANK', 'BANK_TRANSFER', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Bitta to‘lov summasini naqd, karta va terminalga ajratadi. */
export function methodSplit(method: string | null | undefined, amount: number) {
  if (method === 'CASH') return { cash: amount, card: 0, terminal: 0 };
  if (method === 'CARD') return { cash: 0, card: amount, terminal: 0 };
  if (method === 'TERMINAL') return { cash: 0, card: 0, terminal: amount };
  if (method === 'MIXED') {
    const cash = Math.floor(amount / 2);
    return { cash, card: amount - cash, terminal: 0 };
  }
  return { cash: 0, card: 0, terminal: 0 };
}

/**
 * Kassaga ta’sir qiluvchi to‘lov holatlari. REFUND — chiqishda mijozga qaytarilgan pul (qaytim):
 * summa musbat saqlanadi, lekin hisobotda ayiriladi.
 */
export const INCOME_STATUSES = ['PAID', 'REFUND'] as const;

/**
 * Hisobotlar faqat hozir yashayotgan mijozlarning to'lovlarini hisoblaydi: mijoz chiqib ketsa,
 * uning yashashiga tegishli to'lovlar (va qaytimi) hisobot, tushum va qarzdorlikdan chiqadi.
 * Ma'lumot bazada qoladi (yashash tarixi), faqat hisobotga qo'shilmaydi.
 */
export function livePaymentWhere(sectorNumber?: number | null) {
  return { stay: { status: 'ACTIVE', ...(sectorNumber ? { room: { sector: { number: sectorNumber } } } : {}) } };
}

/** Qarzdorlik va yashash hisobotlari uchun: faqat hozir yashayotganlar. */
export const LIVE_STAY_WHERE = { status: 'ACTIVE' } as const;

/** Kassa uchun ishorali summa: qaytim manfiy. */
export function signedAmount(row: { status?: string | null; amount: number }) {
  return row.status === 'REFUND' ? -row.amount : row.amount;
}

/** Kassa tushumi: to‘lovlar minus qaytimlar (boshqa holatlar hisobga olinmaydi). */
export function netIncome(rows: { status?: string | null; amount: number }[]) {
  return rows.reduce((acc, row) => acc + (row.status === 'PAID' || row.status === 'REFUND' ? signedAmount(row) : 0), 0);
}

/** To‘langan summalarni naqd, karta va terminal bo‘yicha ajratadi. Qaytim (REFUND) ayiriladi. */
export function cashCardTotals(rows: { method?: string | null; amount: number; status?: string | null }[]) {
  let cash = 0;
  let card = 0;
  let terminal = 0;
  for (const row of rows) {
    const part = methodSplit(row.method, Math.abs(row.amount));
    const sign = row.status === 'REFUND' ? -1 : 1;
    cash += sign * part.cash;
    card += sign * part.card;
    terminal += sign * part.terminal;
  }
  return { cash, card, terminal };
}

/**
 * Muddatidan oldin chiqib ketgan mijozning turgan har bir kuni shu narxda hisoblanadi
 * (oylik chegirma — kuniga 25 000 — faqat muddatini to‘liq yashaganlarga).
 */
export const EARLY_CHECKOUT_DAY_PRICE = 55_000;

/** "Qaytimlar" panelida yozuv chiqib ketgan kundan boshlab shuncha kun ko‘rinadi, keyin ro‘yxatdan chiqadi. */
export const REFUND_PANEL_DAYS = 40;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Kirishdan chiqishgacha necha kun turgani (Toshkent kalendar kuni bo‘yicha). */
export function stayedDaysBetween(startDate: Date, endDate: Date) {
  return Math.max(0, Math.round((asDay(endDate).getTime() - asDay(startDate).getTime()) / DAY_MS));
}

/** Muzlatish oralig‘i: boshlanish kuni kiradi, tugash kuni kirmaydi — shu kundan hisob yana davom etadi. */
export type FreezeSpan = { startDate: Date; endDate: Date };

/** [from, to) oralig‘iga to‘g‘ri keladigan muzlatilgan kunlar soni. */
export function frozenDaysBetween(freezes: FreezeSpan[], from: Date, to: Date) {
  const a = asDay(from).getTime();
  const b = asDay(to).getTime();
  let sum = 0;
  for (const f of freezes) {
    const s = Math.max(a, asDay(f.startDate).getTime());
    const e = Math.min(b, asDay(f.endDate).getTime());
    if (e > s) sum += Math.round((e - s) / DAY_MS);
  }
  return sum;
}

/**
 * Muzlatishni hisobga olgan to‘lov muddati. `baseDue` — kirish + to‘langan kunlar (muzlatishsiz).
 * To‘langan muddat ichida boshlangan muzlatish muddatni to‘liq uzunligiga suradi: 14.01 gacha to‘lagan
 * mijoz 20.12–30.12 muzlatilsa, muddati 24.01. Muddat o‘tib ketgandan keyin boshlangan muzlatish
 * faqat o‘tgan kunlari bo‘yicha suradi — qarzdor mijozning kechikkan kunlari muzlatilgan kunlarda ko‘paymaydi.
 */
export function frozenDueDate(baseDue: Date, freezes: FreezeSpan[], today: Date = new Date()) {
  let due = asDay(baseDue).getTime();
  const now = asDay(today).getTime();
  const sorted = [...freezes].sort((x, y) => x.startDate.getTime() - y.startDate.getTime());
  for (const f of sorted) {
    const from = asDay(f.startDate).getTime();
    const to = asDay(f.endDate).getTime();
    if (to <= from) continue;
    if (from < due) due += to - from;
    else if (from < now) due += Math.min(to, now) - from;
  }
  return new Date(due);
}

/** Bugun muzlatilgan bo‘lsa — o‘sha muzlatish (aks holda null). */
export function activeFreeze<T extends FreezeSpan>(freezes: T[], today: Date = new Date()) {
  const now = asDay(today).getTime();
  return freezes.find((f) => asDay(f.startDate).getTime() <= now && now < asDay(f.endDate).getTime()) ?? null;
}

/**
 * Chiqishda qaytariladigan summa (qaytim). To‘langan muddat tugamagan bo‘lsa:
 * turgan kunlar kuniga 55 000 dan hisoblanadi, mijoz to‘lagan summadan ayiriladi, qolgani qaytariladi.
 * Masalan: 750 000 to‘lab 10 kun turdi — 10 × 55 000 = 550 000, qaytim 200 000.
 * Qaytim foydalanilmagan kunlar qiymatidan (to‘lovning o‘z narxida) oshmaydi; muddat tugagan bo‘lsa qaytim yo‘q.
 * Muzlatilgan kunlar turgan kunlarga qo‘shilmaydi (ular uchun to‘lov hisoblanmaydi).
 */
export function refundableAmount(
  payments: { status: string; amount: number; days: number; coversFrom: Date | null; coversTo: Date | null }[],
  checkoutDay: Date,
  startDate: Date,
  freezes: FreezeSpan[] = [],
) {
  // To‘lov davrlari (coversFrom/coversTo) muzlatishsiz hisob kunlarida yozilgan:
  // chiqish kuni ham shu hisobga keltiriladi — muzlatilgan kunlar ayiriladi.
  const frozenDays = frozenDaysBetween(freezes, startDate, checkoutDay);
  const out = dateOnly(checkoutDay) - frozenDays * DAY_MS;
  let unusedValue = 0;
  let days = 0;
  let paid = 0;
  let refunded = 0;
  for (const p of payments) {
    if (p.status === 'REFUND') refunded += p.amount;
    if (p.status !== 'PAID') continue;
    paid += p.amount;
    if (!p.days || !p.coversFrom || !p.coversTo) continue;
    const from = dateOnly(p.coversFrom);
    const to = dateOnly(p.coversTo);
    const unused = Math.min(p.days, Math.max(0, Math.round((to - Math.max(out, from)) / DAY_MS)));
    if (!unused) continue;
    days += unused;
    unusedValue += Math.round((p.amount * unused) / p.days);
  }
  const stayedDays = Math.max(0, stayedDaysBetween(startDate, checkoutDay) - frozenDays);
  const charged = stayedDays * EARLY_CHECKOUT_DAY_PRICE;
  // Oldin qaytarilgan summa ayiriladi: bir yashash uchun ikki marta qaytim berilmaydi.
  const netPaid = paid - refunded;
  const amount = days ? Math.max(0, Math.min(unusedValue - refunded, netPaid - charged)) : 0;
  return { days, stayedDays, frozenDays, dayPrice: EARLY_CHECKOUT_DAY_PRICE, charged, paid: netPaid, amount };
}

/** Oylik narxdan kunlik tarif: 750 000 / 30 = 25 000. */
export function dailyPriceFromMonthly(monthlyPrice: number) {
  if (!monthlyPrice || monthlyPrice <= 0) return MONTHLY_DAY_PRICE;
  return Math.round(monthlyPrice / DAYS_PER_MONTH);
}

/** Kunlik yashash = 50 000/kun, oylik = 25 000/kun. */
export function dailyRate(type?: string | null, monthlyPrice?: number) {
  if (type === 'DAILY') return DAILY_STAY_PRICE;
  return dailyPriceFromMonthly(monthlyPrice || DEFAULT_MONTHLY_PRICE);
}

/**
 * To'langan summa qancha kun berganini hisoblaydi.
 * Oylik: 25 000 = 1 kun, 750 000 = 30 kun. Kunlik: 50 000 = 1 kun.
 */
export function daysForAmount(amount: number, monthlyPrice: number, type?: string | null) {
  const daily = dailyRate(type, monthlyPrice);
  if (!daily || !amount || amount <= 0) return 0;
  return Math.floor(amount / daily);
}

/** Kunlarni oy va kunga ajratadi: 45 kun -> { months: 1, days: 15 }. */
export function splitDays(totalDays: number) {
  const days = Math.max(0, Math.trunc(totalDays));
  return { months: Math.floor(days / DAYS_PER_MONTH), days: days % DAYS_PER_MONTH };
}

/** Odam o'qiy oladigan shakl: "3 oy", "1 oy 15 kun", "12 kun". Kunlik va migrantda faqat kun. */
export function describeDays(totalDays: number, type?: string | null) {
  const days = Math.max(0, Math.trunc(totalDays));
  if (!days) return '—';
  if (type === 'DAILY' || type === 'MIGRANT') return `${days} kun`;
  const parts: string[] = [];
  const months = Math.floor(days / DAYS_PER_MONTH);
  const rest = days % DAYS_PER_MONTH;
  if (months) parts.push(`${months} oy`);
  if (rest) parts.push(`${rest} kun`);
  return parts.join(' ');
}

/**
 * To'lov qaysi davrni yopganini hisoblaydi.
 * Hisob kirish kunidan boradi: to'langan jami kunlar shu sanadan qo'shiladi.
 * Keyingi to'lov qolgan kunlar ustiga yoziladi.
 */
export function paymentPeriod(opts: {
  amount: number;
  monthlyPrice: number;
  paidAt: Date;
  startDate?: Date | null;
  currentPaidDays?: number;
  currentPaidUntil?: Date | null;
  type?: string | null;
}) {
  const days = daysForAmount(opts.amount, opts.monthlyPrice, opts.type);
  const origin = asDay(opts.startDate || opts.paidAt);
  const already = Math.max(0, Math.trunc(opts.currentPaidDays || 0));
  const from = addDays(origin, already);
  return { days, from, to: addDays(from, days) };
}

/** To‘lov yopgan sana: paidUntil yo‘q bo‘lsa kirish + to‘langan kunlar. */
export function inferredPaidUntil(stay: {
  paidUntil?: Date | string | null;
  startDate?: Date | string | null;
  paidDays?: number | null;
  endDate?: Date | string | null;
}) {
  if (stay.paidUntil) return stay.paidUntil;
  const start = asDate(stay.startDate);
  const days = Math.max(0, Math.trunc(stay.paidDays || 0));
  if (start && days) return addDays(asDay(start), days);
  return stay.endDate ?? null;
}

/** Chiqish kuni: chiqib ketgan bo'lsa haqiqiy chiqish, aks holda to'lov yopgan sana. */
export function checkoutDate(stay: {
  status?: string | null;
  paidUntil?: Date | string | null;
  startDate?: Date | string | null;
  paidDays?: number | null;
  endDate?: Date | string | null;
}) {
  if (stay.status === 'COMPLETED' && stay.endDate) return stay.endDate;
  return inferredPaidUntil(stay);
}

/**
 * To'lov bekor qilinganda muddatni qaytarib oladi:
 * summa ham, shu to'lov bergan kunlar ham hisobdan chiqariladi.
 */
export function revertPeriod(
  stay: { paidAmount: number; paidUntil: Date | null; paidDays: number },
  payment: { amount: number; days: number },
) {
  const days = payment.days || 0;
  return {
    paidAmount: Math.max(0, stay.paidAmount - payment.amount),
    paidDays: Math.max(0, stay.paidDays - days),
    paidUntil: days && stay.paidUntil ? addDays(stay.paidUntil, -days) : stay.paidUntil,
  };
}

/** Muddatgacha qolgan kun: manfiy bo'lsa muddat o'tib ketgan. */
export function daysLeftUntil(paidUntil: Date | string | null | undefined, from: Date | string = new Date()) {
  const due = asDate(paidUntil);
  const origin = asDate(from);
  if (!due || !origin) return null;
  const day = 24 * 60 * 60 * 1000;
  return Math.ceil((dateOnly(due) - dateOnly(origin)) / day);
}

function asDate(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateOnly(value: Date) {
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
}

/** Eslatma kerakmi: muddat 3 kun yoki kamroq qolganda, shuningdek o'tib ketganda. */
export function needsReminder(daysLeft: number | null) {
  return daysLeft !== null && daysLeft <= REMIND_BEFORE_DAYS;
}

/**
 * Ro'yxat va hisobotlarda ko'rsatiladigan to'lov muddati ma'lumoti.
 * Oylik yashovchida muddat `paidUntil` (kirish + to'langan kunlar), kunlikda chiqish sanasi.
 */
export function periodInfo(
  stay: {
    status?: string | null;
    paidUntil?: Date | null;
    paidDays?: number | null;
    startDate?: Date | null;
    endDate?: Date | null;
    type?: string | null;
  },
  now = new Date(),
) {
  const dueDate = inferredPaidUntil(stay);
  const daysLeft = daysLeftUntil(dueDate, now);
  return {
    dueDate,
    checkoutDate: checkoutDate(stay),
    daysLeft,
    paidDaysLabel: describeDays(stay.paidDays || 0, stay.type),
    overdue: daysLeft !== null && daysLeft < 0,
    dueSoon: needsReminder(daysLeft),
  };
}
