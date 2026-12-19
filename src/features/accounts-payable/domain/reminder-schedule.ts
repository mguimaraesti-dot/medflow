/**
 * Regras do lembrete de WhatsApp por DATA (envio único) — TypeScript
 * puro, reaproveitado pelo cron (`run-accounts-payable-reminders`), pelo
 * `reminderStatus` do DTO, pelo filtro "Pendentes de envio" e pelo
 * cadastro/edição (validação e replicação em recorrências).
 *
 * Datas são `@db.Date` (meia-noite UTC) — comparar e somar dias em UTC
 * preserva o dia de calendário (mesmo cuidado de `formatDateOnlyBR`).
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ReminderScheduleState {
  status: string;
  reminderDate: Date | null;
  lastReminderSentAt: Date | null;
  reminderAutoAttemptedAt: Date | null;
}

/**
 * O cron envia quando: conta PENDENTE, com data de envio, data já chegou
 * (hoje ou um dia que passou sem o cron rodar), nunca enviada (nem pelo
 * botão manual — "considera já enviado") e nunca tentada pelo cron (no
 * máximo uma tentativa automática por conta, para nunca duplicar).
 */
export function isReminderDueForAutoSend(
  payable: ReminderScheduleState,
  today: Date,
): boolean {
  return (
    payable.status === "PENDING" &&
    payable.reminderDate !== null &&
    payable.reminderDate.getTime() <= today.getTime() &&
    payable.lastReminderSentAt === null &&
    payable.reminderAutoAttemptedAt === null
  );
}

export type ReminderDateProblem = "AFTER_DUE_DATE" | "IN_THE_PAST";

/**
 * Valida a data de envio escolhida no cadastro/edição: nunca depois do
 * vencimento, nunca antes de hoje (senão o cron enviaria na hora, fora
 * do dia combinado). `null` = sem lembrete automático, sempre válido.
 */
export function validateReminderDate(
  reminderDate: Date | null,
  dueDate: Date,
  today: Date,
): ReminderDateProblem | null {
  if (reminderDate === null) return null;
  if (reminderDate.getTime() > dueDate.getTime()) return "AFTER_DUE_DATE";
  if (reminderDate.getTime() < today.getTime()) return "IN_THE_PAST";
  return null;
}

/** Dias entre a data de envio e o vencimento (0 = no dia do vencimento). */
export function reminderOffsetDays(reminderDate: Date, dueDate: Date): number {
  return Math.round((dueDate.getTime() - reminderDate.getTime()) / MS_PER_DAY);
}

/**
 * Data de envio de outra ocorrência da mesma recorrência, mantendo a
 * mesma distância do vencimento (ex.: vence dia 10, envia dia 5 → nas
 * próximas, sempre 5 dias antes do vencimento de cada uma).
 */
export function reminderDateForOccurrence(
  occurrenceDueDate: Date,
  offsetDays: number,
): Date {
  const result = new Date(occurrenceDueDate);
  result.setUTCDate(result.getUTCDate() - offsetDays);
  return result;
}
