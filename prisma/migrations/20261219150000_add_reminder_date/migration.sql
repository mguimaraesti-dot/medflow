-- Lembrete de WhatsApp por DATA (envio único) — ADITIVA: pode ir antes do
-- deploy. O código antigo ignora as colunas novas.
--
-- 1) Colunas novas, nullable:
--    - reminderDate: único dia de envio automático do lembrete.
--    - reminderAutoAttemptedAt: reserva atômica do cron (no máximo uma
--      tentativa automática por conta).
-- 2) Decisão explícita do usuário: o lembrete das contas PENDENTES é
--    desligado (reminderEnabled = false) e todas ficam sem data de envio
--    — quem quiser lembrete configura a data na conta (e, em
--    recorrências, ela é replicada para as próximas). Contas pagas,
--    canceladas e excluídas não são tocadas.
ALTER TABLE "accounts_payable" ADD COLUMN "reminderDate" DATE;
ALTER TABLE "accounts_payable" ADD COLUMN "reminderAutoAttemptedAt" TIMESTAMP(3);

CREATE INDEX "accounts_payable_organizationId_reminderDate_idx"
  ON "accounts_payable" ("organizationId", "reminderDate");

UPDATE "accounts_payable"
SET "reminderEnabled" = false
WHERE "status" = 'PENDING' AND "deletedAt" IS NULL AND "reminderEnabled" = true;
