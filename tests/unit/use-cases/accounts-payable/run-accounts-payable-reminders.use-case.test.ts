import { describe, it, expect, vi, afterEach } from "vitest";
import { runAccountsPayableRemindersUseCase } from "@/features/accounts-payable/application/run-accounts-payable-reminders.use-case";
import { sendAccountsPayableWhatsAppReminderUseCase } from "@/features/accounts-payable/application/send-accounts-payable-whatsapp-reminder.use-case";
import type { AccountsPayableRepository } from "@/features/accounts-payable/domain/accounts-payable.repository";
import type { WhatsAppMessagingPort } from "@/features/accounts-payable/domain/whatsapp-messaging.port";
import type { OrganizationSettingsRepository } from "@/features/organization-settings/domain/organization-settings.repository";
import type { SupplierRepository } from "@/features/suppliers/domain/supplier.repository";

vi.mock(
  "@/features/accounts-payable/application/send-accounts-payable-whatsapp-reminder.use-case",
  () => ({ sendAccountsPayableWhatsAppReminderUseCase: vi.fn() }),
);

// 12h de 20/07 em Brasília — longe da borda da meia-noite UTC.
const NOW = new Date("2026-07-20T15:00:00.000Z");
const TODAY = new Date("2026-07-20T00:00:00.000Z");
const SEND_HOUR = 7;

function payable(overrides: Record<string, unknown> = {}) {
  return {
    id: "payable-1",
    status: "PENDING",
    dueDate: new Date("2026-07-25T00:00:00.000Z"),
    reminderDate: TODAY,
    reminderAutoAttemptedAt: null,
    lastReminderSentAt: null,
    ...overrides,
  };
}

function buildDeps(
  candidates: ReturnType<typeof payable>[],
  overrides: { reminderSendHour?: number; claim?: boolean | boolean[] } = {},
) {
  const claimResults = Array.isArray(overrides.claim)
    ? [...overrides.claim]
    : null;
  const accountsPayableRepository = {
    listPendingForReminders: vi.fn().mockResolvedValue(candidates),
    claimReminderAutoSend: vi
      .fn()
      .mockImplementation(async () =>
        claimResults
          ? (claimResults.shift() ?? true)
          : (overrides.claim ?? true),
      ),
  } as unknown as AccountsPayableRepository;

  const organizationSettingsRepository = {
    findByOrganization: vi.fn().mockResolvedValue({
      whatsapp: "11999999999",
      timezone: "America/Sao_Paulo",
      reminderSendHour: overrides.reminderSendHour ?? SEND_HOUR,
    }),
  } as unknown as OrganizationSettingsRepository;

  return {
    accountsPayableRepository,
    organizationSettingsRepository,
    supplierRepository: {
      list: vi.fn().mockResolvedValue([]),
    } as unknown as SupplierRepository,
    whatsAppMessaging: {} as unknown as WhatsAppMessagingPort,
  };
}

describe("runAccountsPayableRemindersUseCase — lembrete por data, envio único", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(sendAccountsPayableWhatsAppReminderUseCase).mockReset();
  });

  function at(date: Date) {
    vi.useFakeTimers();
    vi.setSystemTime(date);
    vi.mocked(sendAccountsPayableWhatsAppReminderUseCase).mockResolvedValue();
  }

  it("envia no dia marcado", async () => {
    at(NOW);
    const deps = buildDeps([payable()]);
    const result = await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sentCount: 1, failedCount: 0 });
    expect(
      deps.accountsPayableRepository.listPendingForReminders,
    ).toHaveBeenCalledWith("org-1", TODAY);
  });

  it("não envia antes do dia marcado", async () => {
    at(NOW);
    const deps = buildDeps([
      payable({ reminderDate: new Date("2026-07-21T00:00:00.000Z") }),
    ]);
    const result = await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();
    expect(result).toEqual({ sentCount: 0, failedCount: 0 });
  });

  it("envia no dia seguinte quando o dia marcado passou sem envio (cron não rodou)", async () => {
    at(NOW);
    const deps = buildDeps([
      payable({ reminderDate: new Date("2026-07-19T00:00:00.000Z") }),
    ]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).toHaveBeenCalledTimes(1);
  });

  it("nunca reenvia: conta já enviada (inclusive pelo botão manual) é ignorada", async () => {
    at(NOW);
    const deps = buildDeps([
      payable({ lastReminderSentAt: new Date("2026-07-18T13:00:00.000Z") }),
    ]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();
    expect(
      deps.accountsPayableRepository.claimReminderAutoSend,
    ).not.toHaveBeenCalled();
  });

  it("nunca tenta de novo automaticamente depois de uma tentativa (mesmo que tenha falhado)", async () => {
    at(NOW);
    const deps = buildDeps([
      payable({
        reminderAutoAttemptedAt: new Date("2026-07-19T10:00:00.000Z"),
      }),
    ]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();
  });

  it("não envia conta paga/cancelada nem sem data", async () => {
    at(NOW);
    const deps = buildDeps([
      payable({ id: "a", status: "PAID" }),
      payable({ id: "b", status: "CANCELLED" }),
      payable({ id: "c", reminderDate: null }),
    ]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();
  });

  it("reserva antes de enviar; quem perde a reserva (execução simultânea) não envia", async () => {
    at(NOW);
    const deps = buildDeps([payable({ id: "a" }), payable({ id: "b" })], {
      claim: [false, true],
    });
    const result = await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(
      deps.accountsPayableRepository.claimReminderAutoSend,
    ).toHaveBeenCalledTimes(2);
    expect(sendAccountsPayableWhatsAppReminderUseCase).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(sendAccountsPayableWhatsAppReminderUseCase).mock.calls[0][0],
    ).toBe("b");
    expect(result).toEqual({ sentCount: 1, failedCount: 0 });
  });

  it("uma falha de envio não interrompe as demais contas do lote", async () => {
    at(NOW);
    vi.mocked(sendAccountsPayableWhatsAppReminderUseCase)
      .mockRejectedValueOnce(new Error("falhou"))
      .mockResolvedValueOnce(undefined);
    const deps = buildDeps([payable({ id: "a" }), payable({ id: "b" })]);
    const result = await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(result).toEqual({ sentCount: 1, failedCount: 1 });
  });

  it("não roda antes da hora configurada, e roda em qualquer hora depois dela", async () => {
    at(new Date("2026-07-20T09:00:00.000Z")); // 06h em Brasília
    let deps = buildDeps([payable()]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();

    at(new Date("2026-07-20T13:30:00.000Z")); // 10h30 em Brasília
    deps = buildDeps([payable()]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).toHaveBeenCalledTimes(1);
  });

  it("usa o dia de Brasília, não o de UTC (22h de 19/07 não envia o lembrete de 20/07)", async () => {
    at(new Date("2026-07-20T01:00:00.000Z")); // 22h de 19/07 em Brasília
    const deps = buildDeps([payable({ reminderDate: TODAY })]);
    await runAccountsPayableRemindersUseCase("org-1", deps);
    expect(sendAccountsPayableWhatsAppReminderUseCase).not.toHaveBeenCalled();
  });
});
