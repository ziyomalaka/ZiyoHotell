"use client";

import { FormEvent, useState } from "react";
import { api } from "@/lib/api";
import { addDays, formatDate, parseDate, todayISO } from "@/lib/format";

/** Ikki sana orasidagi kunlar: tugash kuni kirmaydi (shu kundan hisob davom etadi). */
export function freezeLength(start: string, end: string) {
  if (!start || !end) return 0;
  return Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Muzlatish qo‘yish oynasi. Muzlatilgan kunlarda mijozning to‘lovi hisoblanmaydi —
 * to‘lov muddati shuncha kunga suriladi.
 */
export function FreezeModal({
  stayId,
  customerName,
  dueDate,
  onClose,
  onSaved,
}: {
  stayId: string;
  customerName: string;
  /** Hozirgi to‘lov muddati — yangi muddatni oldindan ko‘rsatish uchun. */
  dueDate?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const today = todayISO();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(todayISO(addDays(parseDate(today), 7)));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const days = freezeLength(startDate, endDate);
  // Muddat ichida boshlansa muddat to‘liq suriladi (muddat o‘tgan bo‘lsa — server kunma-kun hisoblaydi).
  const due = dueDate ? todayISO(dueDate) : "";
  const newDue = due && days > 0 && startDate < due ? formatDate(addDays(parseDate(due), days)) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (days <= 0) {
      setError("Tugash sanasi boshlanish sanasidan keyin bo‘lishi kerak.");
      return;
    }
    setSaving(true);
    try {
      await api(`/api/v1/reception/stays/${stayId}/freezes`, {
        method: "POST",
        body: JSON.stringify({ startDate, endDate, note: note.trim() || undefined }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Muzlatish saqlanmadi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="surface w-full max-w-md p-6" onSubmit={submit}>
        <h2 className="text-lg font-semibold text-navy">Muzlatish</h2>
        <p className="mt-1 text-sm text-muted">{customerName}</p>
        <p className="mt-3 text-sm text-navy">Muzlatilgan kunlarda to‘lov hisoblanmaydi — to‘lov muddati shuncha kunga suriladi.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            Muzlatish sanasi
            <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-2 w-full" />
          </label>
          <label className="block text-sm font-medium">
            Tugash sanasi
            <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-2 w-full" />
          </label>
        </div>
        <p className="mt-2 text-xs text-muted">
          {days > 0
            ? `${days} kun muzlatiladi: ${formatDate(startDate)} dan, ${formatDate(endDate)} dan hisob yana davom etadi.`
            : "Tugash sanasi boshlanish sanasidan keyin bo‘lishi kerak."}
          {newDue ? ` Yangi to‘lov muddati: ${newDue}.` : ""}
        </p>
        <label className="mt-3 block text-sm font-medium">
          Izoh
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Masalan: uyiga ketdi" className="mt-2 w-full" />
        </label>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Bekor qilish
          </button>
          <button className="btn-primary" disabled={saving || days <= 0}>
            {saving ? "Saqlanmoqda..." : "MUZLATISH"}
          </button>
        </div>
      </form>
    </div>
  );
}
