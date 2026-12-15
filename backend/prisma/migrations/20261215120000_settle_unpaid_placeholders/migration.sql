-- Ro'yxatga olishda "To'lamadi" deb yozilgan qator keyingi to'lovdan keyin ham qolib ketgan edi:
-- to'lov qilingan (paidAmount > 0) yashashlardagi bunday qatorlar o'chiriladi. Ular kassaga ta'sir qilmagan.
DELETE FROM "Payment" p
USING "Stay" s
WHERE p."stayId" = s."id"
  AND p."status" = 'UNPAID'
  AND s."paidAmount" > 0;
