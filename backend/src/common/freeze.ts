import { Prisma, PrismaClient } from '@prisma/client';
import { frozenDueDate } from './billing';
import { addDays, parseDate, todayISO } from './datetime';

type Db = Prisma.TransactionClient | PrismaClient;

/** Ro‘yxatlarda "muzlatilgan" (qor parchasi) belgisi uchun kerakli maydonlar. */
export const frozenSelect = { id: true, startDate: true, endDate: true } as const;

/**
 * Yashashning to‘lov muddatini (paidUntil) muzlatishlarni hisobga olib qayta yozadi:
 * kirish + to‘langan kunlar, ustiga muzlatilgan kunlar. Muzlatish qo‘yilganda, olib tashlanganda,
 * to‘lov qo‘shilganda/bekor qilinganda va har kuni (muddat o‘tgandan keyingi muzlatish kunma-kun suradi) chaqiriladi.
 */
export async function syncFrozenDue(db: Db, stayId: string, now = new Date()) {
  const stay = await db.stay.findUnique({
    where: { id: stayId },
    select: { startDate: true, paidDays: true, paidUntil: true, freezes: { select: { startDate: true, endDate: true } } },
  });
  if (!stay) return null;
  const base = addDays(parseDate(todayISO(stay.startDate)), Math.max(0, stay.paidDays));
  const due = frozenDueDate(base, stay.freezes, now);
  if (!stay.paidUntil || stay.paidUntil.getTime() !== due.getTime()) {
    await db.stay.update({ where: { id: stayId }, data: { paidUntil: due } });
  }
  return due;
}

/** Muzlatilgan barcha faol yashashlarning muddatini bugungi kunga yangilaydi. */
export async function syncAllFrozen(db: Db, now = new Date()) {
  const stays = await db.stay.findMany({ where: { status: 'ACTIVE', freezes: { some: {} } }, select: { id: true } });
  for (const s of stays) await syncFrozenDue(db, s.id, now);
  return stays.length;
}
