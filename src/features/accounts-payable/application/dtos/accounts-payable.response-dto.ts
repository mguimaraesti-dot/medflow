import { toMoneyString } from "@/shared/lib/money";
import { todayDateOnlyBR } from "@/shared/lib/format";
import type {
  AccountsPayable,
  PayableStatus,
  PaymentConfirmationSource,
  PaymentOrigin,
} from "../../domain/accounts-payable.entity";

/**
 * Estado do lembrete de WhatsApp, calculado (nunca persistido):
 * - `SENT`: já enviado (cron ou botão) — fato histórico, checado primeiro.
 * - `FAILED`: o cron tentou (reserva gravada) e o envio falhou. Nunca é
 *   reenviado automaticamente (evita duplicidade) — reenvio só pelo botão.
 * - `NOT_APPLICABLE`: sem data de envio, ou conta não está mais PENDENTE.
 * - `PENDING_SEND`: data de envio já chegou e ainda não saiu (o cron
 *   envia na próxima execução).
 * - `NOT_DUE`: data de envio no futuro.
 */
export type AccountsPayableReminderStatus =
  "NOT_DUE" | "PENDING_SEND" | "SENT" | "FAILED" | "NOT_APPLICABLE";

export interface AccountsPayableResponseDTO {
  id: string;
  organizationId: string;
  supplierId: string;
  categoryId: string;
  description: string;
  amount: string;
  dueDate: Date;
  barcode: string | null;
  digitableLine: string | null;
  pixKey: string | null;
  qrCodeUrl: string | null;
  boletoPdfUrl: string | null;
  status: PayableStatus;
  /** Igual a `status`, exceto quando PENDING e já vencida — nunca persistido, só calculado aqui. */
  displayStatus: PayableStatus;
  paymentOrigin: PaymentOrigin;
  recurringBillId: string | null;
  occurrenceNumber: number | null;
  createdByUserId: string;
  createdByUserName: string;
  paidByUserId: string | null;
  paidByUserName: string | null;
  paidAt: Date | null;
  paidVia: PaymentConfirmationSource | null;
  /** Nº da movimentação do Cofre gerada ao pagar via COFRE — `null` sempre que `paymentOrigin` for BANCO ou a conta ainda não foi paga. */
  paidSafeMovementId: string | null;
  /** Quantidade de anexos reais (Google Drive) vinculados — não inclui o boleto legado (`boletoPdfUrl`). */
  attachmentsCount: number;
  /** Único dia de envio automático do lembrete de WhatsApp — `null` = sem lembrete automático. */
  reminderDate: Date | null;
  /** Última vez que o lembrete de WhatsApp foi enviado — `null` se nunca. */
  lastReminderSentAt: Date | null;
  /** Estado do lembrete (ver `AccountsPayableReminderStatus`) — calculado, não persistido. */
  reminderStatus: AccountsPayableReminderStatus;
  deletedAt: Date | null;
  deletedByUserName: string | null;
  deletionReason: string | null;
  createdAt: Date;
}

export function toAccountsPayableResponseDTO(
  payable: AccountsPayable,
  referenceDate: Date = new Date(),
): AccountsPayableResponseDTO {
  // "Hoje" no calendário de Brasília, não em UTC (ver todayDateOnlyBR)
  // — senão uma conta com vencimento hoje vira "Vencida" horas antes da
  // meia-noite real em Brasília. "Vencida" só a partir do dia seguinte
  // ao vencimento.
  const referenceDay = todayDateOnlyBR(referenceDate);
  const displayStatus: PayableStatus =
    payable.status === "PENDING" && payable.dueDate < referenceDay
      ? "OVERDUE"
      : payable.status;

  const reminderStatus: AccountsPayableReminderStatus =
    payable.lastReminderSentAt !== null
      ? "SENT"
      : payable.status !== "PENDING" || payable.reminderDate === null
        ? "NOT_APPLICABLE"
        : payable.reminderAutoAttemptedAt !== null
          ? "FAILED"
          : referenceDay >= payable.reminderDate
            ? "PENDING_SEND"
            : "NOT_DUE";

  return {
    id: payable.id,
    organizationId: payable.organizationId,
    supplierId: payable.supplierId,
    categoryId: payable.categoryId,
    description: payable.description,
    amount: toMoneyString(payable.amount) as string,
    dueDate: payable.dueDate,
    barcode: payable.barcode,
    digitableLine: payable.digitableLine,
    pixKey: payable.pixKey,
    qrCodeUrl: payable.qrCodeUrl,
    boletoPdfUrl: payable.boletoPdfUrl,
    status: payable.status,
    displayStatus,
    paymentOrigin: payable.paymentOrigin,
    recurringBillId: payable.recurringBillId,
    occurrenceNumber: payable.occurrenceNumber,
    createdByUserId: payable.createdByUserId,
    createdByUserName: payable.createdByUserName,
    paidByUserId: payable.paidByUserId,
    paidByUserName: payable.paidByUserName,
    paidAt: payable.paidAt,
    paidVia: payable.paidVia,
    paidSafeMovementId: payable.paidSafeMovementId,
    attachmentsCount: payable.attachmentsCount,
    reminderDate: payable.reminderDate,
    lastReminderSentAt: payable.lastReminderSentAt,
    reminderStatus,
    deletedAt: payable.deletedAt,
    deletedByUserName: payable.deletedByUserName,
    deletionReason: payable.deletionReason,
    createdAt: payable.createdAt,
  };
}
