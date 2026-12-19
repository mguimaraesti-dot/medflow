import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Prisma } from "@prisma/client";
import {
  isReminderDueForAutoSend,
  reminderDateForOccurrence,
  reminderOffsetDays,
  validateReminderDate,
} from "@/features/accounts-payable/domain/reminder-schedule";
import { createAccountsPayableUseCase } from "@/features/accounts-payable/application/create-accounts-payable.use-case";
import { createRecurringAccountsPayableUseCase } from "@/features/accounts-payable/application/create-recurring-accounts-payable.use-case";
import { updateAccountsPayableUseCase } from "@/features/accounts-payable/application/update-accounts-payable.use-case";
import { InvalidReminderDateError } from "@/core/errors/domain-error";
import type { AccountsPayableRepository } from "@/features/accounts-payable/domain/accounts-payable.repository";
import type { RecurringBillRepository } from "@/features/recurring-bills/domain/recurring-bill.repository";

vi.mock("@/core/database/prisma.client", () => ({
  prisma: { auditLog: { create: vi.fn(), createMany: vi.fn() } },
}));

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("regras do lembrete por data (domínio)", () => {
  it("valida: nunca depois do vencimento, nunca antes de hoje, vazio sempre ok", () => {
    const today = d("2026-12-19");
    expect(validateReminderDate(null, d("2026-12-30"), today)).toBeNull();
    expect(
      validateReminderDate(d("2026-12-30"), d("2026-12-30"), today),
    ).toBeNull();
    expect(
      validateReminderDate(d("2026-12-19"), d("2026-12-30"), today),
    ).toBeNull();
    expect(validateReminderDate(d("2026-12-31"), d("2026-12-30"), today)).toBe(
      "AFTER_DUE_DATE",
    );
    expect(validateReminderDate(d("2026-12-18"), d("2026-12-30"), today)).toBe(
      "IN_THE_PAST",
    );
  });

  it("mantém a mesma distância do vencimento nas outras ocorrências", () => {
    const offset = reminderOffsetDays(d("2027-01-05"), d("2027-01-10"));
    expect(offset).toBe(5);
    expect(reminderDateForOccurrence(d("2027-02-10"), offset)).toEqual(
      d("2027-02-05"),
    );
    expect(reminderDateForOccurrence(d("2027-03-01"), 0)).toEqual(
      d("2027-03-01"),
    );
  });

  it("envio automático só quando a data chegou, pendente, nunca enviado nem tentado", () => {
    const today = d("2026-12-19");
    const base = {
      status: "PENDING",
      reminderDate: today,
      lastReminderSentAt: null,
      reminderAutoAttemptedAt: null,
    };
    expect(isReminderDueForAutoSend(base, today)).toBe(true);
    expect(
      isReminderDueForAutoSend(
        { ...base, reminderDate: d("2026-12-18") },
        today,
      ),
    ).toBe(true);
    expect(
      isReminderDueForAutoSend(
        { ...base, reminderDate: d("2026-12-20") },
        today,
      ),
    ).toBe(false);
    expect(
      isReminderDueForAutoSend({ ...base, reminderDate: null }, today),
    ).toBe(false);
    expect(isReminderDueForAutoSend({ ...base, status: "PAID" }, today)).toBe(
      false,
    );
    expect(
      isReminderDueForAutoSend(
        { ...base, lastReminderSentAt: new Date() },
        today,
      ),
    ).toBe(false);
    expect(
      isReminderDueForAutoSend(
        { ...base, reminderAutoAttemptedAt: new Date() },
        today,
      ),
    ).toBe(false);
  });
});

describe("cadastro e edição com data de envio", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T15:00:00.000Z")); // 12h de 19/12 em Brasília
  });
  afterEach(() => vi.useRealTimers());

  const createInput = {
    supplierId: "s-1",
    categoryId: "c-1",
    description: "Lavanderia",
    amount: 100,
    dueDate: d("2026-12-30"),
    paymentOrigin: "BANCO" as const,
  };

  it("cadastro recusa data depois do vencimento ou antes de hoje", async () => {
    const accountsPayableRepository = {
      create: vi.fn(),
    } as unknown as AccountsPayableRepository;
    for (const reminderDate of [d("2026-12-31"), d("2026-12-18")]) {
      await expect(
        createAccountsPayableUseCase(
          { ...createInput, reminderDate } as never,
          "u-1",
          "org-1",
          { accountsPayableRepository },
        ),
      ).rejects.toThrow(InvalidReminderDateError);
    }
    expect(accountsPayableRepository.create).not.toHaveBeenCalled();
  });

  it("cadastro sem data salva sem lembrete", async () => {
    const create = vi.fn().mockResolvedValue({ id: "p-1" });
    await createAccountsPayableUseCase(
      { ...createInput, reminderDate: null } as never,
      "u-1",
      "org-1",
      {
        accountsPayableRepository: {
          create,
        } as unknown as AccountsPayableRepository,
      },
    );
    expect(create.mock.calls[0][0].reminderDate).toBeNull();
  });

  it("recorrência: cada ocorrência recebe a data com a mesma distância do vencimento", async () => {
    const createMany = vi
      .fn()
      .mockImplementation((items: Record<string, unknown>[]) =>
        items.map((data) => ({ id: `p-${data.occurrenceNumber}`, ...data })),
      );
    await createRecurringAccountsPayableUseCase(
      {
        ...createInput,
        firstDueDate: d("2027-01-10"),
        reminderDate: d("2027-01-05"),
        periodicity: "MONTHLY",
        maxOccurrences: 3,
      },
      "u-1",
      "org-1",
      {
        accountsPayableRepository: {
          createMany,
        } as unknown as AccountsPayableRepository,
        recurringBillRepository: {
          create: vi.fn().mockResolvedValue({ id: "r-1" }),
        } as unknown as RecurringBillRepository,
      },
    );
    const items = createMany.mock.calls[0][0] as {
      reminderDate: Date | null;
    }[];
    expect(items.map((item) => item.reminderDate)).toEqual([
      d("2027-01-05"),
      d("2027-02-05"),
      d("2027-03-05"),
    ]);
  });

  function payable(overrides: Record<string, unknown> = {}) {
    return {
      id: "p-1",
      organizationId: "org-1",
      status: "PENDING",
      supplierId: "s-1",
      categoryId: "c-1",
      description: "Lavanderia",
      amount: new Prisma.Decimal("100.00"),
      dueDate: d("2026-12-30"),
      recurringBillId: null,
      occurrenceNumber: null,
      reminderDate: null,
      reminderAutoAttemptedAt: null,
      lastReminderSentAt: null,
      ...overrides,
    };
  }

  const updateInput = {
    supplierId: "s-1",
    categoryId: "c-1",
    description: "Lavanderia",
    amount: 100,
    dueDate: d("2026-12-30"),
    paymentOrigin: "BANCO" as const,
    scope: "SINGLE" as const,
    reminderDate: null as Date | null,
  };

  it("edição: data antiga que já passou pode ficar como está; trocar por outra no passado não", async () => {
    const update = vi.fn().mockResolvedValue({});
    const repo = {
      findById: vi
        .fn()
        .mockResolvedValue(payable({ reminderDate: d("2026-12-10") })),
      update,
    } as unknown as AccountsPayableRepository;

    await updateAccountsPayableUseCase(
      "p-1",
      { ...updateInput, reminderDate: d("2026-12-10") },
      "u-1",
      "org-1",
      { accountsPayableRepository: repo },
    );
    expect(update.mock.calls[0][1].resetReminderAttempt).toBe(false);

    await expect(
      updateAccountsPayableUseCase(
        "p-1",
        { ...updateInput, reminderDate: d("2026-12-11") },
        "u-1",
        "org-1",
        { accountsPayableRepository: repo },
      ),
    ).rejects.toThrow(InvalidReminderDateError);
  });

  it("edição 'esta e as próximas': replica a distância para as próximas pendentes não enviadas", async () => {
    const current = payable({
      recurringBillId: "r-1",
      occurrenceNumber: 1,
      dueDate: d("2027-01-10"),
    });
    const siblings = [
      current,
      {
        id: "p-2",
        status: "PENDING",
        occurrenceNumber: 2,
        dueDate: d("2027-02-10"),
        lastReminderSentAt: null,
      },
      {
        id: "p-3",
        status: "PENDING",
        occurrenceNumber: 3,
        dueDate: d("2027-03-10"),
        lastReminderSentAt: new Date(),
      },
      {
        id: "p-4",
        status: "PAID",
        occurrenceNumber: 4,
        dueDate: d("2027-04-10"),
        lastReminderSentAt: null,
      },
    ];
    const setReminderDates = vi.fn();
    const repo = {
      findById: vi.fn().mockResolvedValue(current),
      update: vi.fn().mockResolvedValue({}),
      listByRecurringBill: vi.fn().mockResolvedValue(siblings),
      updateManyForSeries: vi.fn(),
      setReminderDates,
    } as unknown as AccountsPayableRepository;

    await updateAccountsPayableUseCase(
      "p-1",
      {
        ...updateInput,
        dueDate: d("2027-01-10"),
        reminderDate: d("2027-01-07"),
        scope: "SERIES",
      },
      "u-1",
      "org-1",
      { accountsPayableRepository: repo },
    );

    expect(setReminderDates).toHaveBeenCalledWith([
      { id: "p-2", reminderDate: d("2027-02-07") },
    ]);
  });
});
