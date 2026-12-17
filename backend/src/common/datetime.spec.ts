import { paymentStatusFromAmounts, stayDebt } from './datetime';
import { homePath, normalizeRole } from './roles';
import { activeFreeze, capacityMonthlyPrice, cashCardTotals, checkoutDate, daysForAmount, describeDays, frozenDaysBetween, frozenDueDate, netIncome, paymentPeriod, refundableAmount } from './billing';

describe('money source of truth', () => {
  it('UNPAID when paid is 0', () => {
    expect(paymentStatusFromAmounts(100000, 0)).toBe('UNPAID');
  });
  it('PARTIAL when paid is between', () => {
    expect(paymentStatusFromAmounts(100000, 40000)).toBe('PARTIAL');
  });
  it('PAID when paid covers expected', () => {
    expect(paymentStatusFromAmounts(100000, 100000)).toBe('PAID');
  });
  it('does not go negative', () => {
    expect(stayDebt(100, 150)).toBe(0);
  });
});

describe('roles', () => {
  it('maps legacy aliases', () => {
    expect(normalizeRole('SOFTWARE_ADMIN')).toBe('SYSTEM_ADMIN');
    expect(normalizeRole('BOSHLIQ')).toBe('MANAGER');
  });
  it('homes', () => {
    expect(homePath('SYSTEM_ADMIN')).toBe('/admin');
    expect(homePath('MANAGER')).toBe('/manager');
    expect(homePath('RECEPTION')).toBe('/register');
  });
});

describe('billing period', () => {
  it('25 000 so‘m = 1 kun, 750 000 = 30 kun = 1 oy', () => {
    expect(daysForAmount(25000, 750000)).toBe(1);
    expect(daysForAmount(750000, 750000)).toBe(30);
    expect(daysForAmount(2250000, 750000)).toBe(90);
    expect(describeDays(90)).toBe('3 oy');
    expect(describeDays(45)).toBe('1 oy 15 kun');
  });

  it('kunlik yashashda 50 000 so‘m = 1 kun', () => {
    expect(daysForAmount(50000, 750000, 'DAILY')).toBe(1);
    expect(daysForAmount(150000, 750000, 'DAILY')).toBe(3);
    expect(daysForAmount(750000, 750000, 'DAILY')).toBe(15);
    expect(describeDays(3, 'DAILY')).toBe('3 kun');
    const startDate = new Date(Date.UTC(2026, 8, 1, 12, 0, 0));
    const paidAt = new Date(Date.UTC(2026, 8, 1, 15, 0, 0));
    const period = paymentPeriod({
      amount: 50000,
      monthlyPrice: 750000,
      paidAt,
      startDate,
      type: 'DAILY',
    });
    expect(period.days).toBe(1);
    expect(period.to.toISOString().slice(0, 10)).toBe('2026-09-02');
  });

  it('hisob kirish kunidan boshlanadi', () => {
    const startDate = new Date(Date.UTC(2026, 8, 1, 12, 0, 0));
    const paidAt = new Date(Date.UTC(2026, 8, 8, 15, 40, 0));
    const period = paymentPeriod({ amount: 750000, monthlyPrice: 750000, paidAt, startDate });
    expect(period.days).toBe(30);
    expect(period.from.toISOString().slice(0, 10)).toBe('2026-09-01');
    expect(period.to.toISOString().slice(0, 10)).toBe('2026-10-01');
  });

  it('keyingi to‘lov kirish kunidan hisoblangan kunlar ustiga qo‘shiladi', () => {
    const startDate = new Date(Date.UTC(2026, 8, 1, 12, 0, 0));
    const paidAt = new Date(Date.UTC(2026, 8, 20, 9, 0, 0));
    const period = paymentPeriod({
      amount: 750000,
      monthlyPrice: 750000,
      paidAt,
      startDate,
      currentPaidDays: 30,
    });
    expect(period.from.toISOString().slice(0, 10)).toBe('2026-10-01');
    expect(period.to.toISOString().slice(0, 10)).toBe('2026-10-31');
  });

  it('chiqish kuni to‘lov yopgan sana, chiqib ketganda haqiqiy sana', () => {
    const planned = checkoutDate({
      status: 'ACTIVE',
      paidUntil: new Date(Date.UTC(2026, 9, 1, 12, 0, 0)),
      endDate: null,
    });
    const actual = checkoutDate({
      status: 'COMPLETED',
      paidUntil: new Date(Date.UTC(2026, 9, 1, 12, 0, 0)),
      endDate: new Date(Date.UTC(2026, 8, 20, 12, 0, 0)),
    });
    expect(planned instanceof Date ? planned.toISOString().slice(0, 10) : planned).toBe('2026-10-01');
    expect(actual instanceof Date ? actual.toISOString().slice(0, 10) : actual).toBe('2026-09-20');
  });

  it('paidUntil yo‘q bo‘lsa chiqish kirish + to‘langan kunlardan chiqadi', () => {
    const planned = checkoutDate({
      status: 'ACTIVE',
      startDate: new Date(Date.UTC(2026, 8, 1, 12, 0, 0)),
      paidDays: 30,
      paidUntil: null,
      endDate: null,
    });
    expect(planned instanceof Date ? planned.toISOString().slice(0, 10) : planned).toBe('2026-10-01');
  });
});

describe('capacity pricing', () => {
  it('prices rooms by number of beds, "up to N"', () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9, 14, 16].map(capacityMonthlyPrice)).toEqual([
      1200000, 950000, 950000, 900000, 900000, 850000, 850000, 750000, 750000, 750000,
    ]);
  });

  it('paying above the monthly price adds extra days', () => {
    // 2 kishilik: 1 200 000 / 30 = 40 000 so‘m kuniga.
    expect(daysForAmount(1200000, capacityMonthlyPrice(2), 'MONTHLY')).toBe(30);
    expect(daysForAmount(1500000, capacityMonthlyPrice(2), 'MONTHLY')).toBe(37);
    expect(describeDays(37, 'MONTHLY')).toContain('1 oy');
  });
});

describe('checkout refund', () => {
  const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`);
  const pay = (amount: number, days: number, from: string, to: string) => ({
    status: 'PAID',
    amount,
    days,
    coversFrom: day(from),
    coversTo: day(to),
  });

  it('charges the days stayed at 55 000 and returns the rest', () => {
    // 750 000 to'lab 10 kun turdi: 10 x 55 000 = 550 000 ushlab qolinadi, qaytim 200 000.
    const r = refundableAmount([pay(750000, 30, '2026-11-01', '2026-12-01')], day('2026-11-11'), day('2026-11-01'));
    expect(r).toEqual({ days: 20, stayedDays: 10, frozenDays: 0, dayPrice: 55000, charged: 550000, paid: 750000, amount: 200000 });
  });

  it('does not charge frozen days', () => {
    // 15 kun o'tdi, shundan 5 kuni muzlatilgan: 10 x 55 000 hisoblanadi, qaytim 200 000.
    const freezes = [{ startDate: day('2026-11-05'), endDate: day('2026-11-10') }];
    const r = refundableAmount([pay(750000, 30, '2026-11-01', '2026-12-01')], day('2026-11-16'), day('2026-11-01'), freezes);
    expect(r).toMatchObject({ days: 20, stayedDays: 10, frozenDays: 5, amount: 200000 });
  });

  it('counts every payment of the stay and subtracts earlier refunds', () => {
    const payments = [pay(750000, 30, '2026-11-01', '2026-12-01'), pay(750000, 30, '2026-12-01', '2026-12-31')];
    // 20 kun turdi: 1 500 000 - 20 x 55 000 = 400 000.
    expect(refundableAmount(payments, day('2026-11-21'), day('2026-11-01')).amount).toBe(400000);
    const refunded = [...payments, { status: 'REFUND', amount: 100000, days: 0, coversFrom: null, coversTo: null }];
    expect(refundableAmount(refunded, day('2026-11-21'), day('2026-11-01')).amount).toBe(300000);
  });

  it('returns nothing when the days stayed cost more than was paid', () => {
    // 3 oy to'lab 40 kun turdi: 2 250 000 - 40 x 55 000 = 50 000; 41 kunda esa qaytim yo'q.
    const payments = [pay(2250000, 90, '2026-09-01', '2026-11-30')];
    expect(refundableAmount(payments, day('2026-10-11'), day('2026-09-01')).amount).toBe(50000);
    expect(refundableAmount(payments, day('2026-10-12'), day('2026-09-01')).amount).toBe(0);
  });

  it('never refunds more than the unused days are worth', () => {
    // Migrant kuniga 100 000 to'lagan: 5 kun turdi, qolgan 5 kun = 500 000 dan oshmaydi.
    const r = refundableAmount([pay(1000000, 10, '2026-11-01', '2026-11-11')], day('2026-11-06'), day('2026-11-01'));
    expect(r.amount).toBe(500000);
  });

  it('returns nothing after the paid period ends', () => {
    const r = refundableAmount([pay(750000, 30, '2026-11-01', '2026-12-01')], day('2026-12-05'), day('2026-11-01'));
    expect(r).toMatchObject({ days: 0, amount: 0 });
  });

  it('subtracts refunds from cash income', () => {
    const rows = [
      { status: 'PAID', amount: 900000, method: 'CASH' },
      { status: 'REFUND', amount: 200000, method: 'CASH' },
      { status: 'UNPAID', amount: 50000, method: 'CASH' },
    ];
    expect(netIncome(rows)).toBe(700000);
    expect(cashCardTotals(rows.filter((r) => r.status !== 'UNPAID')).cash).toBe(700000);
  });
});

describe('freeze', () => {
  const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const freeze = (from: string, to: string) => ({ startDate: day(from), endDate: day(to) });

  it('moves the due date by the whole freeze when it starts inside the paid period', () => {
    // 14.01 gacha to'lagan, 20.12–30.12 muzlatildi: muddat 24.01.
    expect(iso(frozenDueDate(day('2027-01-14'), [freeze('2026-12-20', '2026-12-30')], day('2026-12-17')))).toBe('2027-01-24');
  });

  it('stops the overdue days from growing while an overdue guest is frozen', () => {
    // Muddat 01.12 da tugagan, 05.12–15.12 muzlatildi.
    const f = [freeze('2026-12-05', '2026-12-15')];
    expect(iso(frozenDueDate(day('2026-12-01'), f, day('2026-12-03')))).toBe('2026-12-01');
    expect(iso(frozenDueDate(day('2026-12-01'), f, day('2026-12-10')))).toBe('2026-12-06');
    expect(iso(frozenDueDate(day('2026-12-01'), f, day('2026-12-20')))).toBe('2026-12-11');
  });

  it('counts frozen days inside a range and finds the active freeze', () => {
    const f = [freeze('2026-12-05', '2026-12-15'), freeze('2026-12-20', '2026-12-22')];
    expect(frozenDaysBetween(f, day('2026-12-01'), day('2026-12-21'))).toBe(11);
    expect(activeFreeze(f, day('2026-12-14'))).toBe(f[0]);
    expect(activeFreeze(f, day('2026-12-15'))).toBeNull();
  });
});
