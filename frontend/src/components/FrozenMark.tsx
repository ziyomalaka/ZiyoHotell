"use client";

import { formatDate } from "@/lib/format";

/**
 * Qor parchasi: mijoz bugun muzlatilgan (to‘lovi hisoblanmayapti). Ismning yonida turadi,
 * ustiga borilganda muzlatish sanalari ko‘rinadi. Muzlatilmagan bo‘lsa hech narsa chiqmaydi.
 */
export function FrozenMark({
  freeze,
  withText = false,
  className = "",
}: {
  freeze?: { startDate: string; endDate: string } | null;
  /** Belgi yonida "Muzlatilgan · 30.12 gacha" yozuvi ham chiqsin. */
  withText?: boolean;
  className?: string;
}) {
  if (!freeze) return null;
  const label = `Muzlatilgan: ${formatDate(freeze.startDate)} – ${formatDate(freeze.endDate)}`;
  return (
    <span title={label} aria-label={label} role="img" className={`inline-flex shrink-0 items-center gap-1 align-middle text-[#2f7fd1] ${className}`}>
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5M3.5 9l2.5 3-2.5 3M20.5 9 18 12l2.5 3" />
      </svg>
      {withText ? <span className="text-xs font-semibold">Muzlatilgan · {formatDate(freeze.endDate)} gacha</span> : null}
    </span>
  );
}
