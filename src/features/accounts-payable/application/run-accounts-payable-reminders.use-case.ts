import { logger } from "@/core/logger/logger";
import { getBusinessDay } from "@/shared/lib/business-day";
import { isReminderDueForAutoSend } from "../domain/reminder-schedule";
import type { AccountsPayableRepository } from "../domain/accounts-payable.repository";
import type { OrganizationSettingsRepository } from "@/features/organization-settings/domain/organization-settings.repository";
import type { SupplierRepository } from "@/features/suppliers/domain/supplier.repository";
import type { WhatsAppMessagingPort } from "../domain/whatsapp-messaging.port";
import { sendAccountsPayableWhatsAppReminderUseCase } from "./send-accounts-payable-whatsapp-reminder.use-case";

interface Deps {
  accountsPayableRepository: AccountsPayableRepository;
  organizationSettingsRepository: OrganizationSettingsRepository;
  supplierRepository: SupplierRepository;
  whatsAppMessaging: WhatsAppMessagingPort;
}

export interface RunAccountsPayableRemindersResult {
  sentCount: number;
  failedCount: number;
}

/**
 * Hora atual (0-23) no timezone informado — usada pra comparar com
 * `OrganizationSettings.reminderSendHour`. A rota do cron não tem mais
 * um `schedule` do Vercel disparando 1x/dia (Hobby só permite cron
 * nativo diário, sem configuração dinâmica — ver comentário na rota);
 * um serviço externo chama a rota com frequência maior, e é essa
 * checagem que decide se é a hora certa de processar os lembretes.
 */
function currentHourInTimezone(timezone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    hourCycle: "h23",
  });
  return Number(formatter.format(new Date()));
}

/**
 * Núcleo do cron de lembretes (`app/api/cron/accounts-payable-reminders/route.ts`).
 *
 * Lembrete por DATA, envio único: a conta só é enviada no dia de
 * `reminderDate` — ou, se o cron não rodou nesse dia, na próxima
 * execução, enquanto continuar PENDENTE. Nunca duplica:
 * - conta já enviada (cron ou botão manual) não é enviada de novo;
 * - antes de enviar, cada conta é RESERVADA com um UPDATE condicional
 *   (`claimReminderAutoSend`) — duas execuções simultâneas (cron da
 *   Vercel + serviço externo, ou duas chamadas na mesma hora) nunca
 *   enviam a mesma conta;
 * - a reserva fica gravada mesmo se o envio falhar: no máximo UMA
 *   tentativa automática por conta. Falhou → aparece como "falhou" na
 *   tela e o reenvio é manual (botão), nunca automático — uma falha
 *   ambígua (ex.: timeout depois da mensagem sair) não vira duplicata.
 *
 * Só roda a partir de `OrganizationSettings.reminderSendHour` (`>=`, não
 * `===`): a rota pode ser chamada com qualquer frequência (cron diário
 * da Vercel ou serviço externo de hora em hora) e a reserva garante que
 * cada conta sai uma vez só.
 */
export async function runAccountsPayableRemindersUseCase(
  organizationId: string,
  deps: Deps,
): Promise<RunAccountsPayableRemindersResult> {
  const settings =
    await deps.organizationSettingsRepository.findByOrganization(
      organizationId,
    );

  // Sem settings, cai no default (7h) já embutido no schema — mas sem
  // registro nenhum de OrganizationSettings a organização não tem nem
  // WhatsApp configurado, então não há pra quem enviar de qualquer jeito.
  if (!settings) {
    return { sentCount: 0, failedCount: 0 };
  }

  const currentHour = currentHourInTimezone(settings.timezone);
  if (currentHour < settings.reminderSendHour) {
    return { sentCount: 0, failedCount: 0 };
  }

  // "Hoje" no timezone da organização, não em UTC puro — `new Date();
  // setUTCHours(0,0,0,0)` truncava pro dia corrente em UTC, que a
  // partir de ~21h no horário de Brasília já é o dia seguinte (mesmo
  // bug documentado em `todayDateOnlyBR`, `shared/lib/format.ts`).
  // Isso fazia o lembrete de "0 dias" disparar no dia errado quando
  // `reminderSendHour` cai tarde o suficiente pra cruzar essa borda.
  const today = getBusinessDay(settings.timezone, new Date());

  const candidates =
    await deps.accountsPayableRepository.listPendingForReminders(
      organizationId,
      today,
    );

  // A query já filtra; conferir de novo aqui é defesa em profundidade (e
  // deixa a regra testável sem depender do repositório).
  const due = candidates.filter((payable) =>
    isReminderDueForAutoSend(payable, today),
  );

  if (due.length === 0) {
    logger.info("Cron de lembretes de WhatsApp concluído", {
      organizationId,
      candidateCount: candidates.length,
      sentCount: 0,
      failedCount: 0,
    });
    return { sentCount: 0, failedCount: 0 };
  }

  let sentCount = 0;
  let failedCount = 0;

  // Evita reconsultar, pra cada conta do lote, dados que o cron já tem
  // em mãos (settings) ou que são baratos de buscar uma vez só
  // (fornecedores da organização) — sem isso,
  // sendAccountsPayableWhatsAppReminderUseCase repetiria essas 3
  // buscas a cada iteração. O contrato da função não muda (mesmos
  // métodos, mesmas assinaturas), só a origem do dado dentro do lote.
  const payableById = new Map(due.map((payable) => [payable.id, payable]));
  const suppliers = await deps.supplierRepository.list(organizationId);
  const supplierById = new Map(
    suppliers.map((supplier) => [supplier.id, supplier]),
  );

  const batchDeps: Deps = {
    ...deps,
    accountsPayableRepository: {
      ...deps.accountsPayableRepository,
      findById: async (id) => payableById.get(id) ?? null,
    },
    organizationSettingsRepository: {
      ...deps.organizationSettingsRepository,
      findByOrganization: async () => settings,
    },
    supplierRepository: {
      ...deps.supplierRepository,
      findById: async (id) => supplierById.get(id) ?? null,
    },
  };

  for (const payable of due) {
    const claimed = await deps.accountsPayableRepository.claimReminderAutoSend(
      payable.id,
      new Date(),
    );
    if (!claimed) {
      // Outra execução (ou o botão manual) chegou antes — não envia.
      continue;
    }
    try {
      await sendAccountsPayableWhatsAppReminderUseCase(
        payable.id,
        organizationId,
        null,
        batchDeps,
      );
      sentCount += 1;
    } catch (error) {
      failedCount += 1;
      logger.error("Falha ao enviar lembrete do cron para uma conta", {
        organizationId,
        accountsPayableId: payable.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  logger.info("Cron de lembretes de WhatsApp concluído", {
    organizationId,
    candidateCount: candidates.length,
    sentCount,
    failedCount,
  });

  return { sentCount, failedCount };
}
