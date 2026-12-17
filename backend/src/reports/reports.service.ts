import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UZ_MONTHS, addDays, dayEnd, dayStart, parseDate, todayISO } from '../common/datetime';
import { GENDERS, genderLabel, roomGender } from '../common/gender';
import {
  cashCardTotals,
  EARLY_CHECKOUT_DAY_PRICE,
  frozenDaysBetween,
  INCOME_STATUSES,
  LIVE_STAY_WHERE,
  livePaymentWhere,
  methodSplit,
  netIncome,
  periodInfo,
  REFUND_PANEL_DAYS,
  signedAmount,
  stayedDaysBetween,
} from '../common/billing';
import { sectorBreakdown } from '../common/sector';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  private range(from?: string, to?: string) {
    const where: { gte?: Date; lte?: Date } = {};
    if (from) where.gte = dayStart(from);
    if (to) where.lte = dayEnd(to);
    return Object.keys(where).length ? where : undefined;
  }

  /** Sektor filtri: `floor` so‘rov parametri endi sektor raqamini bildiradi (1 va undan katta). */
  private level(floor?: number | string | null) {
    const value = Number(floor);
    return Number.isInteger(value) && value >= 1 ? value : null;
  }

  async customersReport(from?: string, to?: string, roomId?: string, status?: string, floor?: number) {
    const dates = this.range(from, to);
    const level = this.level(floor);
    const stays = await this.prisma.stay.findMany({
      where: {
        ...(dates ? { startDate: dates } : {}),
        ...(roomId ? { roomId } : {}),
        ...(status ? { status } : {}),
        ...(level ? { room: { sector: { number: level } } } : {}),
      },
      include: { customer: true, room: true, bed: true },
      orderBy: { startDate: 'asc' },
    });
    const active = level
      ? await this.prisma.occupancy.count({ where: { bed: { room: { sector: { number: level } } } } })
      : await this.prisma.occupancy.count();
    // Chiqib ketganlar hisobot jadvaliga (summasi bilan) qo'shilmaydi; kirgan/chiqqanlar soni esa harakat sifatida qoladi.
    const shown = status ? stays : stays.filter((s) => s.status === LIVE_STAY_WHERE.status);
    return {
      floor: level,
      total: shown.length,
      arrived: stays.length,
      left: stays.filter((s) => s.status === 'COMPLETED').length,
      living: status === 'ACTIVE' ? stays.length : active,
      rows: shown.map((s) => ({ ...s, ...periodInfo(s) })),
    };
  }

  /**
   * To'lov muddati hisoboti: kimning muddati qachon tugaydi.
   * Muddati yaqin va o'tib ketganlar birinchi turadi.
   */
  async paymentDueReport(floor?: number) {
    const level = this.level(floor);
    const stays = await this.prisma.stay.findMany({
      where: { status: 'ACTIVE', occupancy: { isNot: null }, ...(level ? { room: { sector: { number: level } } } : {}) },
      include: {
        customer: true,
        room: { include: { sector: true } },
        bed: true,
        payments: { where: { status: 'PAID' }, orderBy: { paidAt: 'desc' }, take: 1, select: { paidAt: true, amount: true } },
      },
    });
    const rows = stays
      .map((s) => {
        const info = periodInfo(s);
        return {
          stayId: s.id,
          customerId: s.customerId,
          fullName: s.customer.fullName,
          phone: s.customer.phone,
          passportId: s.customer.passportId,
          birthDate: s.customer.birthDate,
          gender: s.customer.gender,
          floor: s.room.floor,
          sector: s.room.sector
            ? { number: s.room.sector.number, name: s.room.sector.name, floor: s.room.sector.floor }
            : null,
          room: s.room.number,
          bed: s.bed.number,
          type: s.type,
          startDate: s.startDate,
          lastPaidAt: s.payments[0]?.paidAt ?? null,
          lastPaidAmount: s.payments[0]?.amount ?? null,
          monthlyPrice: s.monthlyPrice,
          paidAmount: s.paidAmount,
          paidDays: s.paidDays,
          ...info,
        };
      })
      .sort((a, b) => {
        if (a.daysLeft === null) return 1;
        if (b.daysLeft === null) return -1;
        return a.daysLeft - b.daysLeft;
      });
    return {
      floor: level,
      total: rows.length,
      overdue: rows.filter((r) => r.overdue).length,
      dueSoon: rows.filter((r) => r.dueSoon && !r.overdue).length,
      // `ok` emas: javob o‘ramidagi boolean `ok` bilan aralashib, frontend 0 ni xato deb o‘qiydi.
      current: rows.filter((r) => r.daysLeft !== null && !r.dueSoon).length,
      // Migrantda keyingi summa oldindan ma'lum emas (har safar kelishiladi), shuning uchun qo'shilmaydi.
      expected: rows.filter((r) => r.dueSoon && r.type !== 'MIGRANT').reduce((acc, r) => acc + r.monthlyPrice, 0),
      rows,
    };
  }

  async paymentsReport(from?: string, to?: string, floor?: number) {
    const paidAt = this.range(from, to);
    const level = this.level(floor);
    const payments = await this.prisma.payment.findMany({
      where: {
        ...(paidAt ? { paidAt } : {}),
        // Faqat hozir yashayotganlarning to'lovlari — chiqib ketganlarniki hisobotga qo'shilmaydi.
        ...livePaymentWhere(level),
        NOT: { status: 'CANCELLED' },
      },
      include: { customer: true, stay: { include: { room: true, bed: true } }, createdBy: { select: { id: true, fullName: true } } },
      orderBy: { paidAt: 'desc' },
    });
    // Kassa tushumi = to'lovlar minus chiqishda qaytarilgan pul (qaytim, REFUND).
    const income = payments.filter((p) => (INCOME_STATUSES as readonly string[]).includes(p.status));
    const sum = (type?: string) => netIncome(income.filter((p) => (type ? p.type === type : true)));
    const unpaidDebt = await this.prisma.stay.findMany({
      where: { ...LIVE_STAY_WHERE, ...(level ? { room: { sector: { number: level } } } : {}) },
      select: { totalAmount: true, paidAmount: true, status: true },
    });
    const unpaidStays = unpaidDebt.filter((s) => s.paidAmount < s.totalAmount);
    const paidRows = payments.filter((p) => p.status === 'PAID');
    const refundRows = payments.filter((p) => p.status === 'REFUND');
    const split = cashCardTotals(income);
    return {
      floor: level,
      daily: sum('DAILY'),
      monthly: sum('MONTHLY'),
      migrant: sum('MIGRANT'),
      migrantCount: paidRows.filter((p) => p.type === 'MIGRANT').length,
      total: sum(),
      cash: split.cash,
      card: split.card,
      terminal: split.terminal,
      paid: sum(),
      refund: refundRows.reduce((acc, p) => acc + p.amount, 0),
      refundCount: refundRows.length,
      partial: 0,
      unpaid: unpaidStays.reduce((acc, s) => acc + Math.max(0, s.totalAmount - s.paidAmount), 0),
      unpaidCount: unpaidStays.length,
      departedRefunds: await this.departedRefunds(from, to, level),
      rows: payments,
    };
  }

  /** "Qaytimlar" paneli: oxirgi 40 kundagi barcha qaytimlar. */
  async refundPanel(floor?: number | null, now = new Date()) {
    return this.departedRefunds(undefined, undefined, floor, now);
  }

  /**
   * Chiqib ketgan mijozlarga qaytarilgan pul (qaytim). Har qatorda kim, qachon kirib qachon chiqdi,
   * qaysi xona va o‘rindan, necha kun turdi va qaytim qanday hisoblangani (turgan kunlar × 55 000,
   * to‘lagan summadan ayirilib). Tushumga kirmaydi — panelda va hisobotlarda alohida ko‘rsatiladi.
   * Yozuv chiqib ketgan kundan 40 kun ko‘rinadi, keyin hamma joydan chiqadi (yashash tarixi bazada qoladi).
   * `from`/`to` — hisobot davri; u 40 kunlik oyna bilan kesishtiriladi.
   */
  async departedRefunds(from?: string, to?: string, floor?: number | null, now = new Date()) {
    const windowStart = todayISO(addDays(parseDate(todayISO(now)), -(REFUND_PANEL_DAYS - 1)));
    const start = from && from > windowStart ? from : windowStart;
    const level = this.level(floor);
    const refunds = await this.prisma.payment.findMany({
      where: {
        status: 'REFUND',
        paidAt: { gte: dayStart(start), ...(to ? { lte: dayEnd(to) } : {}) },
        stay: { status: 'COMPLETED', ...(level ? { room: { sector: { number: level } } } : {}) },
      },
      select: {
        id: true,
        amount: true,
        method: true,
        paidAt: true,
        customer: { select: { fullName: true, phone: true } },
        stay: {
          select: {
            type: true,
            startDate: true,
            endDate: true,
            room: { select: { number: true, floor: true, sector: { select: { number: true, name: true, floor: true } } } },
            bed: { select: { number: true } },
            checkedOutBy: { select: { fullName: true } },
            payments: { where: { status: 'PAID' }, select: { amount: true } },
            freezes: { select: { startDate: true, endDate: true } },
          },
        },
      },
      orderBy: { paidAt: 'desc' },
    });
    const rows = refunds.map((r) => {
      const endDate = r.stay.endDate ?? r.paidAt;
      // Muzlatilgan kunlar turgan kunlarga qo‘shilmaydi (ular uchun to‘lov hisoblanmaydi).
      const frozenDays = frozenDaysBetween(r.stay.freezes, r.stay.startDate, endDate);
      const stayedDays = Math.max(0, stayedDaysBetween(r.stay.startDate, endDate) - frozenDays);
      const paid = r.stay.payments.reduce((acc, p) => acc + p.amount, 0);
      const charged = stayedDays * EARLY_CHECKOUT_DAY_PRICE;
      return {
        id: r.id,
        fullName: r.customer.fullName,
        phone: r.customer.phone,
        type: r.stay.type,
        sector: r.stay.room.sector,
        floor: r.stay.room.floor,
        room: r.stay.room.number,
        bed: r.stay.bed.number,
        startDate: r.stay.startDate,
        endDate,
        stayedDays,
        frozenDays,
        dayPrice: EARLY_CHECKOUT_DAY_PRICE,
        charged,
        paid,
        remaining: Math.max(0, paid - charged),
        amount: r.amount,
        method: r.method,
        checkedOutBy: r.stay.checkedOutBy?.fullName ?? null,
        // Necha kundan keyin paneldan chiqadi: chiqqan kuni 40, ertasiga 39, ...
        keepDays: Math.max(1, REFUND_PANEL_DAYS - stayedDaysBetween(r.paidAt, now)),
      };
    });
    return {
      floor: level,
      keepDays: REFUND_PANEL_DAYS,
      total: rows.reduce((acc, r) => acc + r.amount, 0),
      count: rows.length,
      ...cashCardTotals(refunds.map((r) => ({ method: r.method, amount: r.amount }))),
      rows,
    };
  }

  async occupancyReport(floor?: number) {
    const level = this.level(floor);
    const rooms = await this.prisma.room.findMany({
      where: level ? { sector: { number: level } } : {},
      include: { level: true, sector: true, beds: { include: { occupancy: true } } },
      orderBy: [{ sector: { number: 'asc' } }, { floor: 'asc' }, { number: 'asc' }],
    });
    const allBeds = rooms.flatMap((r) => r.beds);
    const activeBeds = allBeds.filter((b) => b.status === 'ACTIVE' && rooms.find((r) => r.id === b.roomId)?.status === 'ACTIVE');
    const occupied = activeBeds.filter((b) => b.occupancy).length;
    const repair = allBeds.filter((b) => b.status === 'REPAIR' || rooms.find((r) => r.id === b.roomId)?.status === 'REPAIR').length;
    let full = 0;
    let partial = 0;
    let empty = 0;
    let repairRooms = 0;
    for (const room of rooms) {
      if (room.status === 'REPAIR' || room.status === 'INACTIVE') {
        repairRooms += 1;
        continue;
      }
      const occ = room.beds.filter((b) => b.occupancy).length;
      if (occ <= 0) empty += 1;
      else if (occ >= room.capacity) full += 1;
      else partial += 1;
    }
    return {
      floor: level,
      sectors: sectorBreakdown(rooms),
      genders: this.genderBreakdown(rooms),
      rooms: rooms.length,
      beds: allBeds.length,
      occupied,
      free: activeBeds.length - occupied,
      repair,
      full,
      partial,
      empty,
      repairRooms,
      percent: activeBeds.length ? Math.round((occupied / activeBeds.length) * 100) : 0,
    };
  }

  async checkHistoryReport(from?: string, to?: string, floor?: number) {
    const at = this.range(from, to);
    const level = this.level(floor);
    return this.prisma.checkLog.findMany({
      where: {
        ...(at ? { at } : {}),
        ...(level ? { stay: { room: { sector: { number: level } } } } : {}),
      },
      include: { customer: true, stay: { include: { room: true, bed: true } }, createdBy: { select: { id: true, fullName: true } } },
      orderBy: { at: 'desc' },
    });
  }

  /** Jinslar kesimida bandlik: bollar va qizlar xonalari alohida. */
  private genderBreakdown(
    rooms: { status: string; gender: string; beds: { status: string; occupancy: unknown }[] }[],
  ) {
    return GENDERS.map((gender) => {
      const list = rooms.filter((r) => roomGender(r.gender) === gender);
      let beds = 0;
      let occupied = 0;
      for (const room of list) {
        const inactive = room.status !== 'ACTIVE';
        for (const bed of room.beds) {
          if (bed.status === 'ACTIVE' && !inactive) beds += 1;
          if (bed.occupancy) occupied += 1;
        }
      }
      return {
        gender,
        name: genderLabel(gender),
        rooms: list.length,
        beds,
        occupied,
        free: Math.max(0, beds - occupied),
        percent: beds ? Math.round((occupied / beds) * 100) : 0,
      };
    });
  }

  /**
   * Kirim-chiqim hisoboti: davr kesimida qancha mijoz kirdi, qancha chiqdi
   * va shu davrda qancha to'lov tushdi. Kunlik / haftalik / oylik / yillik.
   */
  async movementReport(range?: string, floor?: number) {
    const view = movementView(range);
    const level = this.level(floor);
    const buckets = buildBuckets(view);
    const since = buckets[0].start;

    const [logs, payments] = await Promise.all([
      this.prisma.checkLog.findMany({
        where: { at: { gte: since }, ...(level ? { stay: { room: { sector: { number: level } } } } : {}) },
        select: { type: true, at: true },
      }),
      this.prisma.payment.findMany({
        where: {
          paidAt: { gte: since },
          NOT: { status: 'CANCELLED' },
          // Kirim-chiqim sonlari harakat sifatida qoladi; tushumga faqat yashayotganlarning to'lovi kiradi.
          ...livePaymentWhere(level),
        },
        select: { amount: true, paidAt: true, method: true, status: true },
      }),
    ]);

    // Qaytim (REFUND) shu davr tushumidan ayiriladi.
    const paid = payments.filter((p) => (INCOME_STATUSES as readonly string[]).includes(p.status));
    const index = new Map(buckets.map((b) => [b.key, { ...b, in: 0, out: 0, income: 0, cash: 0, card: 0, terminal: 0 }]));
    for (const log of logs) {
      const row = index.get(bucketKey(log.at, view));
      if (!row) continue;
      if (log.type === 'CHECK_OUT') row.out += 1;
      else row.in += 1;
    }
    for (const pay of paid) {
      const row = index.get(bucketKey(pay.paidAt, view));
      if (!row) continue;
      const sign = pay.status === 'REFUND' ? -1 : 1;
      row.income += signedAmount(pay);
      const part = methodSplit(pay.method, pay.amount);
      row.cash += sign * part.cash;
      row.card += sign * part.card;
      row.terminal += sign * part.terminal;
    }

    const rows = [...index.values()]
      .map(({ start, ...row }) => ({ ...row, net: row.in - row.out }))
      .reverse();
    const living = await this.prisma.occupancy.count({
      where: level ? { bed: { room: { sector: { number: level } } } } : {},
    });
    const split = cashCardTotals(paid);

    return {
      range: view,
      floor: level,
      living,
      totalIn: rows.reduce((a, r) => a + r.in, 0),
      totalOut: rows.reduce((a, r) => a + r.out, 0),
      totalIncome: rows.reduce((a, r) => a + r.income, 0),
      cash: split.cash,
      card: split.card,
      terminal: split.terminal,
      departedRefunds: await this.departedRefunds(todayISO(since), undefined, level),
      rows,
    };
  }
}

export type MovementView = 'daily' | 'weekly' | 'monthly' | 'yearly';

/** Kelgan qiymatni to'g'ri kesimga keltiradi, noto'g'ri bo'lsa kunlik. */
export function movementView(range?: string): MovementView {
  if (range === 'weekly' || range === 'monthly' || range === 'yearly') return range;
  return 'daily';
}

/** Sanani kesim kalitiga aylantiradi (Toshkent vaqti bo'yicha). */
function bucketKey(date: Date, view: MovementView) {
  const iso = todayISO(date);
  if (view === 'yearly') return iso.slice(0, 4);
  if (view === 'monthly') return iso.slice(0, 7);
  if (view === 'weekly') return weekKey(iso);
  return iso;
}

/** Hafta kaliti: "2026-W36" (hafta dushanbadan boshlanadi). */
function weekKey(iso: string) {
  const monday = weekMonday(iso);
  const thursday = addDays(monday, 3);
  const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const firstThursday = addDays(weekMonday(todayISO(jan4)), 3);
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Shu sana tushgan haftaning dushanbasi. */
function weekMonday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const shift = (date.getUTCDay() + 6) % 7;
  return addDays(date, -shift);
}

/** Hisobot uchun davrlar ro'yxati: eng eskisidan bugungacha. */
function buildBuckets(view: MovementView) {
  const today = todayISO();
  const [year, month, day] = today.split('-').map(Number);
  const list: { key: string; label: string; start: Date }[] = [];

  if (view === 'daily') {
    for (let i = 29; i >= 0; i -= 1) {
      const date = addDays(new Date(Date.UTC(year, month - 1, day, 12)), -i);
      const iso = todayISO(date);
      list.push({ key: iso, label: dayLabel(iso), start: dayStart(iso) });
    }
    return list;
  }
  if (view === 'weekly') {
    for (let i = 11; i >= 0; i -= 1) {
      const monday = addDays(weekMonday(today), -7 * i);
      const iso = todayISO(monday);
      const endIso = todayISO(addDays(monday, 6));
      list.push({
        key: weekKey(iso),
        label: `${shortDay(iso)} — ${shortDay(endIso)}`,
        start: dayStart(iso),
      });
    }
    return list;
  }
  if (view === 'monthly') {
    for (let i = 11; i >= 0; i -= 1) {
      const date = new Date(Date.UTC(year, month - 1 - i, 1, 12));
      const iso = todayISO(date).slice(0, 7);
      list.push({
        key: iso,
        label: `${UZ_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`,
        start: dayStart(`${iso}-01`),
      });
    }
    return list;
  }
  for (let i = 4; i >= 0; i -= 1) {
    const y = year - i;
    list.push({ key: String(y), label: `${y}-yil`, start: dayStart(`${y}-01-01`) });
  }
  return list;
}

function dayLabel(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}-${UZ_MONTHS[Number(m) - 1]} ${y}`;
}

function shortDay(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
}

export type { Prisma };
