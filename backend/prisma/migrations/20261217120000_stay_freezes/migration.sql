-- Muzlatish: shu kunlar oralig'ida mijozning to'lovi hisoblanmaydi (to'lov muddati suriladi).
CREATE TABLE "Freeze" (
    "id" TEXT NOT NULL,
    "stayId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Freeze_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Freeze_stayId_idx" ON "Freeze"("stayId");

ALTER TABLE "Freeze" ADD CONSTRAINT "Freeze_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "Stay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Freeze" ADD CONSTRAINT "Freeze_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
