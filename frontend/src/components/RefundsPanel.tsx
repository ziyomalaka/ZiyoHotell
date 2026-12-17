"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { EmptyState, ErrorState } from "@/components/EmptyState";
import { SectorFilter } from "@/components/SectorFilter";
import { displayUzPhone, floorLabel, formatDate, formatMoney, methodLabel, sectorLabel, stayTypeLabel } from "@/lib/format";

type Scope = "reception" | "admin" | "manager";

/** Har panelning "Qaytimlar" sahifasi. */
export const REFUNDS_HREF: Record<Scope, string> = {
  reception: "/refunds",
  admin: "/admin/refunds",
  manager: "/manager/refunds",
};

/** Chiqib ketgan mijozga qaytarilgan pul va u qanday hisoblangani. */
export type RefundRow = {
  id: string;
  fullName: string;
  phone?: string | null;
  type: string;
  sector?: { number: number; name: string; floor?: number | null } | null;
  floor: number;
  room: string;
  bed: number;
  startDate: string;
  endDate: string;
  stayedDays: number;
  /** Muzlatilgan kunlar — turgan kunlarga qo‘shilmagan. */
  frozenDays?: number;
  dayPrice: number;
  charged: number;
  paid: number;
  remaining: number;
  amount: number;
  method: string;
  checkedOutBy?: string | null;
  /** Necha kundan keyin paneldan chiqadi. */
  keepDays: number;
};

export type RefundData = {
  keepDays: number;
  total: number;
  count: number;
  cash: number;
  card: number;
  terminal: number;
  rows: RefundRow[];
};

/**
 * "Qaytimlar" paneli: chiqib ketgan mijozlarga qaytarilgan pul. Kim, qachon kirib qachon chiqdi,
 * qaysi xona va o‘rindan, necha kun turgani va qaytim qanday hisoblangani
 * (turgan kunlar × 55 000, to‘lagan summadan ayirilib). Yozuv chiqib ketgan kundan 40 kun ko‘rinadi.
 */
export function RefundsPanel({ scope }: { scope: Scope }) {
  const [floor, setFloor] = useState("");
  const [data, setData] = useState<RefundData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    api<RefundData>(`/api/v1/${scope}/refunds${floor ? `?floor=${floor}` : ""}`)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(false);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [scope, floor]);

  const rows = data?.rows || [];
  const keepDays = data?.keepDays || 40;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <SectorFilter scope={scope} value={floor} onChange={setFloor} />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="stat-quiet">
          <p>Qaytarilgan jami</p>
          <strong className="text-lg">{formatMoney(data?.total || 0)}</strong>
        </div>
        <div className="stat-quiet">
          <p>Mijozlar</p>
          <strong>{data?.count || 0} ta</strong>
        </div>
        <div className="stat-quiet">
          <p>Naqd</p>
          <strong className="text-lg">{formatMoney(data?.cash || 0)}</strong>
        </div>
        <div className="stat-quiet">
          <p>Karta</p>
          <strong className="text-lg">{formatMoney(data?.card || 0)}</strong>
        </div>
        <div className="stat-quiet">
          <p>Terminal</p>
          <strong className="text-lg">{formatMoney(data?.terminal || 0)}</strong>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">
        Qaytim = to‘lagan summa − turgan kunlar × {formatMoney(rows[0]?.dayPrice || 55000)}. Har bir yozuv mijoz chiqib ketgan
        kundan {keepDays} kun ko‘rinadi, keyin ro‘yxatdan o‘chadi. Bu summa tushumga kirmaydi.
      </p>

      {error ? (
        <div className="mt-4">
          <ErrorState />
        </div>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mijoz</th>
              <th>Sektor</th>
              <th>Xona / O‘rin</th>
              <th>Turi</th>
              <th>Kirgan</th>
              <th>Chiqqan</th>
              <th>Turgan</th>
              <th>Kuniga hisob</th>
              <th>To‘lagan</th>
              <th>Qolgan summa</th>
              <th>Qaytarilgan</th>
              <th>Kim chiqargan</th>
              <th>Ro‘yxatda</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <span className="font-medium">{r.fullName}</span>
                  {r.phone ? <span className="block text-xs text-muted">{displayUzPhone(r.phone)}</span> : null}
                </td>
                <td>{r.sector ? sectorLabel(r.sector) : floorLabel(r.floor)}</td>
                <td className="whitespace-nowrap">
                  {r.room}-xona · {r.bed}-o‘rin
                </td>
                <td>{stayTypeLabel(r.type)}</td>
                <td className="whitespace-nowrap">{formatDate(r.startDate)}</td>
                <td className="whitespace-nowrap">{formatDate(r.endDate)}</td>
                <td className="whitespace-nowrap">
                  {r.stayedDays} kun
                  {r.frozenDays ? <span className="block text-xs text-muted">+{r.frozenDays} kun muzlatilgan</span> : null}
                </td>
                <td className="tabular whitespace-nowrap">
                  {r.stayedDays} × {formatMoney(r.dayPrice)} = {formatMoney(r.charged)}
                </td>
                <td className="tabular whitespace-nowrap">{formatMoney(r.paid)}</td>
                <td className="tabular whitespace-nowrap">{formatMoney(r.remaining)}</td>
                <td className="tabular whitespace-nowrap font-semibold">
                  {formatMoney(r.amount)}
                  <span className="block text-xs font-normal text-muted">{methodLabel(r.method)}</span>
                </td>
                <td>{r.checkedOutBy || "—"}</td>
                <td className="whitespace-nowrap">{r.keepDays} kun qoldi</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && !rows.length ? (
        <EmptyState className="mt-4" text={`Oxirgi ${keepDays} kunda chiqib ketgan mijozlarga qaytim berilmagan.`} />
      ) : null}
    </div>
  );
}

/**
 * Hisobotlardagi "Chiqib ketgan mijozlar qaytimlari" kartasi (tushumga kirmaydi). Ustiga borilganda
 * (telefonda bosilganda) har mijoz: qayerdan, qachon kirib qachon chiqdi, kuniga 55 000 dan hisob,
 * to‘lagani va qolgan summa. "Batafsil" — shu panelning "Qaytimlar" sahifasi.
 */
export function DepartedRefundsCard({
  data,
  scope,
  className = "",
}: {
  data?: RefundData | null;
  scope: Scope;
  className?: string;
}) {
  const rows = data?.rows || [];
  return (
    <div
      tabIndex={rows.length ? 0 : undefined}
      className={`stat-quiet group relative outline-none focus-visible:ring-2 focus-visible:ring-gold ${rows.length ? "cursor-help" : ""} ${className}`}
    >
      <p>Chiqib ketgan mijozlar qaytimlari</p>
      <strong className="text-lg">{formatMoney(data?.total || 0)}</strong>
      <span className="mt-1 block text-[11px] text-muted">
        {data?.count || 0} ta mijoz · tushumga kirmaydi · oxirgi {data?.keepDays || 40} kun
        {rows.length ? " · batafsil uchun ustiga boring" : ""}
      </span>
      <Link href={REFUNDS_HREF[scope]} className="mt-1 inline-block text-xs font-medium text-royal underline-offset-2 hover:underline">
        Qaytimlar sahifasi →
      </Link>
      {rows.length ? (
        <div
          role="tooltip"
          className="invisible absolute left-0 top-full z-30 mt-2 max-h-80 w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-line bg-card p-3 text-xs text-navy opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
        >
          <ul className="divide-y divide-line">
            {rows.map((row) => (
              <li key={row.id} className="py-2 first:pt-0 last:pb-0">
                <span className="block font-semibold">{row.fullName}</span>
                <span className="block text-muted">
                  {row.sector ? sectorLabel(row.sector) : floorLabel(row.floor)} · {row.room}-xona · {row.bed}-o‘rin
                </span>
                <span className="block">
                  Kirgan {formatDate(row.startDate)} · chiqqan {formatDate(row.endDate)} · {row.stayedDays} kun turdi
                  {row.frozenDays ? ` (+${row.frozenDays} kun muzlatilgan)` : ""}
                </span>
                <span className="block">
                  Kuniga {formatMoney(row.dayPrice)} × {row.stayedDays} = {formatMoney(row.charged)}
                </span>
                <span className="block">To‘lagan: {formatMoney(row.paid)}</span>
                <span className="block">Qolgan summa: {formatMoney(row.remaining)}</span>
                <span className="block font-semibold">
                  Qaytarilgan: {formatMoney(row.amount)} · {methodLabel(row.method)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
