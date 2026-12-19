import { describe, it, expect } from "vitest";
import { Prisma } from "@prisma/client";
import { toAccountsPayableResponseDTO } from "@/features/accounts-payable/application/dtos/accounts-payable.response-dto";
import type { AccountsPayable } from "@/features/accounts-payable/domain/accounts-payable.entity";

function buildPayable(
  overrides: Partial<AccountsPayable> = {},
): AccountsPayable {
  return {
    id: "payable-1",
    organizationId: "org-1",
    publicToken: "token-1",
    supplierId: "supplier-1",
    categoryId: "cat-1",
    description: "Aluguel",
    amount: new Prisma.Decimal("2000"),
    dueDate: new Date("2026-07-05T00:00:00.000Z"),
    barcode: null,
    digitableLine: null,
    pixKey: null,
    qrCodeUrl: null,
    boletoPdfUrl: null,
    status: "PENDING",
    paymentOrigin: "BANCO",
    recurringBillId: null,
    occurrenceNumber: null,
    createdByUserId: "user-1",
    createdByUserName: "Marcelo Guimarães",
    paidByUserId: null,
    paidByUserName: null,
    paidAt: null,
    paidVia: null,
    paidSafeMovementId: null,
    attachmentsCount: 0,
    reminderEnabled: false,
    reminderDate: null,
    reminderAutoAttemptedAt: null,
    lastReminderSentAt: null,
    lastReminderMessageId: null,
    deletedAt: null,
    deletedByUserId: null,
    deletedByUserName: null,
    deletionReason: null,
    createdAt: new Date("2026-07-01T00:00:00.000Z"),
    updatedAt: new Date("2026-07-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("toAccountsPayableResponseDTO", () => {
  it("vira OVERDUE quando PENDING e o vencimento já passou", () => {
    const referenceDate = new Date("2026-07-10T00:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(buildPayable(), referenceDate);

    expect(dto.status).toBe("PENDING");
    expect(dto.displayStatus).toBe("OVERDUE");
  });

  it("permanece PENDING quando o vencimento ainda não chegou", () => {
    const referenceDate = new Date("2026-07-01T00:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(buildPayable(), referenceDate);

    expect(dto.displayStatus).toBe("PENDING");
  });

  it("permanece PENDING no próprio dia do vencimento, mesmo mais tarde no dia (nunca compara horário)", () => {
    const referenceDate = new Date("2026-07-05T23:59:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ dueDate: new Date("2026-07-05T00:00:00.000Z") }),
      referenceDate,
    );

    expect(dto.displayStatus).toBe("PENDING");
  });

  it("vira OVERDUE só a partir do dia seguinte ao vencimento, no horário de Brasília", () => {
    // 2026-07-06T03:00:01Z = 2026-07-06T00:00:01 em Brasília (UTC-3) —
    // já é o dia seguinte no calendário de Brasília.
    const referenceDate = new Date("2026-07-06T03:00:01.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ dueDate: new Date("2026-07-05T00:00:00.000Z") }),
      referenceDate,
    );

    expect(dto.displayStatus).toBe("OVERDUE");
  });

  it("não vira OVERDUE horas antes da meia-noite real em Brasília, mesmo já sendo o dia seguinte em UTC (bug corrigido)", () => {
    // 2026-07-06T01:00:00Z = 2026-07-05T22:00:00 em Brasília — já é dia
    // 6 em UTC, mas ainda é dia 5 (o próprio dia do vencimento) em
    // Brasília. Reproduz o bug relatado: conta cadastrada com
    // vencimento hoje nascendo "vencida" a partir de ~21h de Brasília.
    const referenceDate = new Date("2026-07-06T01:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ dueDate: new Date("2026-07-05T00:00:00.000Z") }),
      referenceDate,
    );

    expect(dto.displayStatus).toBe("PENDING");
  });

  it("PAID nunca vira OVERDUE, mesmo com vencimento no passado", () => {
    const referenceDate = new Date("2026-07-10T00:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ status: "PAID" }),
      referenceDate,
    );

    expect(dto.displayStatus).toBe("PAID");
  });

  it("CANCELLED nunca vira OVERDUE, mesmo com vencimento no passado", () => {
    const referenceDate = new Date("2026-07-10T00:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ status: "CANCELLED" }),
      referenceDate,
    );

    expect(dto.displayStatus).toBe("CANCELLED");
  });

  it("serializa amount como string decimal fixa", () => {
    const dto = toAccountsPayableResponseDTO(buildPayable());
    expect(dto.amount).toBe("2000.00");
  });
});

describe("toAccountsPayableResponseDTO — reminderStatus", () => {
  it("SENT quando lastReminderSentAt está preenchido", () => {
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ lastReminderSentAt: new Date("2026-07-01T12:00:00Z") }),
    );

    expect(dto.reminderStatus).toBe("SENT");
  });

  it("permanece SENT mesmo depois de a conta ser paga (fato histórico imutável)", () => {
    const dto = toAccountsPayableResponseDTO(
      buildPayable({
        status: "PAID",
        lastReminderSentAt: new Date("2026-07-01T12:00:00Z"),
      }),
    );

    expect(dto.reminderStatus).toBe("SENT");
  });

  it("PENDING_SEND quando a data de envio já chegou e nunca foi enviado", () => {
    const referenceDate = new Date("2026-07-02T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ reminderDate: new Date("2026-06-30T00:00:00.000Z") }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("PENDING_SEND");
  });

  it("NOT_DUE quando a data de envio ainda não chegou", () => {
    const referenceDate = new Date("2026-06-20T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ reminderDate: new Date("2026-06-30T00:00:00.000Z") }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("NOT_DUE");
  });

  it("NOT_APPLICABLE quando a conta não tem data de envio", () => {
    const referenceDate = new Date("2026-07-02T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ reminderDate: null }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("NOT_APPLICABLE");
  });

  it("FAILED quando o cron tentou, não conseguiu enviar e a conta segue pendente", () => {
    const referenceDate = new Date("2026-07-02T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({
        reminderDate: new Date("2026-06-30T00:00:00.000Z"),
        reminderAutoAttemptedAt: new Date("2026-06-30T10:00:00.000Z"),
      }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("FAILED");
  });

  it("NOT_APPLICABLE quando a conta já não está mais PENDING (paga) e nunca teve lembrete enviado", () => {
    const referenceDate = new Date("2026-07-02T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ status: "PAID" }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("NOT_APPLICABLE");
  });

  it("NOT_APPLICABLE quando a conta foi cancelada e nunca teve lembrete enviado", () => {
    const referenceDate = new Date("2026-07-02T12:00:00.000Z");
    const dto = toAccountsPayableResponseDTO(
      buildPayable({ status: "CANCELLED" }),
      referenceDate,
    );

    expect(dto.reminderStatus).toBe("NOT_APPLICABLE");
  });
});
