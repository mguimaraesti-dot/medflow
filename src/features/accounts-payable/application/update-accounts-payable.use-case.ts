import { prisma } from "@/core/database/prisma.client";
import { logger } from "@/core/logger/logger";
import {
  ForbiddenError,
  NotFoundError,
  PayableAlreadyProcessedError,
} from "@/core/errors/domain-error";
import type { AccountsPayableRepository } from "../domain/accounts-payable.repository";
import type { AccountsPayable } from "../domain/accounts-payable.entity";
import type { UpdateAccountsPayableInput } from "./dtos/update-accounts-payable.dto";
import {
  FULL_ACCOUNTS_PAYABLE_VISIBILITY,
  isAccountsPayableVisible,
  isCategoryAllowed,
  type AccountsPayableVisibility,
} from "../domain/accounts-payable-visibility";
import { InvalidReminderDateError } from "@/core/errors/domain-error";
import { todayDateOnlyBR } from "@/shared/lib/format";
import {
  reminderDateForOccurrence,
  reminderOffsetDays,
  validateReminderDate,
} from "../domain/reminder-schedule";

interface Deps {
  accountsPayableRepository: AccountsPayableRepository;
}

/**
 * Edição escopada: fornecedor/categoria/vencimento/valor/observação, só
 * enquanto a conta está PENDENTE (status nunca muda por aqui). Quando a
 * conta pertence a uma recorrência e `scope: "SERIES"` é escolhido, propaga
 * fornecedor/categoria/descrição pras próximas ocorrências ainda PENDENTES
 * (cada uma mantém seu próprio vencimento e valor) — ocorrências já pagas
 * ou canceladas nunca são tocadas.
 */
export async function updateAccountsPayableUseCase(
  id: string,
  input: UpdateAccountsPayableInput,
  updatedByUserId: string,
  organizationId: string,
  deps: Deps,
  visibility: AccountsPayableVisibility = FULL_ACCOUNTS_PAYABLE_VISIBILITY,
): Promise<AccountsPayable> {
  const payable = await deps.accountsPayableRepository.findById(id);
  if (
    !payable ||
    payable.organizationId !== organizationId ||
    !isAccountsPayableVisible(payable, visibility)
  ) {
    throw new NotFoundError("Conta a pagar", id);
  }

  // Perfil Administrativo não move uma conta para Salários/Freelancer etc.
  if (!isCategoryAllowed(input.categoryId, visibility)) {
    throw new ForbiddenError("usar esta categoria em contas a pagar");
  }

  // Data de envio do lembrete: só valida (nunca depois do vencimento,
  // nunca antes de hoje) quando muda — salvar uma conta cuja data já
  // passou sem mexer nela continua permitido.
  const newReminderDate = input.reminderDate ?? null;
  const reminderChanged = !sameDay(
    newReminderDate,
    payable.reminderDate ?? null,
  );
  const reminderProblem = validateReminderDate(
    newReminderDate,
    input.dueDate,
    todayDateOnlyBR(),
  );
  if (
    reminderProblem === "AFTER_DUE_DATE" ||
    (reminderProblem === "IN_THE_PAST" && reminderChanged)
  ) {
    throw new InvalidReminderDateError(reminderProblem);
  }

  if (payable.status !== "PENDING") {
    throw new PayableAlreadyProcessedError(id);
  }

  const changes = {
    supplierId: input.supplierId,
    categoryId: input.categoryId,
    description: input.description,
    amount: input.amount.toFixed(2),
    dueDate: input.dueDate,
    paymentOrigin: input.paymentOrigin,
    barcode: input.barcode,
    pixKey: input.pixKey,
    reminderDate: newReminderDate,
    // Data nova numa conta ainda não enviada libera uma nova tentativa
    // automática (ex.: a anterior falhou). Já enviada continua enviada.
    resetReminderAttempt: reminderChanged,
  };

  const applyToSeries = input.scope === "SERIES" && payable.recurringBillId;
  const reason = applyToSeries
    ? "Alteração aplicada para recorrência."
    : "Alteração aplicada apenas nesta ocorrência.";

  const updated = await deps.accountsPayableRepository.update(id, changes);

  await prisma.auditLog.create({
    data: {
      userId: updatedByUserId,
      entity: "AccountsPayable",
      entityId: id,
      action: "UPDATE",
      reason,
      before: {
        supplierId: payable.supplierId,
        categoryId: payable.categoryId,
        description: payable.description,
        amount: payable.amount.toFixed(2),
        dueDate: payable.dueDate,
        paymentOrigin: payable.paymentOrigin,
        barcode: payable.barcode,
        pixKey: payable.pixKey,
        reminderDate: payable.reminderDate,
      },
      after: {
        ...changes,
        resetReminderAttempt: undefined,
      },
    },
  });

  if (applyToSeries) {
    const siblings = await deps.accountsPayableRepository.listByRecurringBill(
      payable.recurringBillId as string,
    );
    const futurePending = siblings.filter(
      (sibling) =>
        sibling.id !== id &&
        sibling.status === "PENDING" &&
        (sibling.occurrenceNumber ?? 0) > (payable.occurrenceNumber ?? 0),
    );

    if (futurePending.length > 0) {
      const siblingIds = futurePending.map((sibling) => sibling.id);
      // Vencimento é sempre o da própria ocorrência — nunca sobrescrito em
      // lote, por isso não entra em `UpdateManyForSeriesInput`.
      const siblingChanges = {
        supplierId: input.supplierId,
        categoryId: input.categoryId,
        description: input.description,
        // Origem do pagamento é característica da série inteira, propaga
        // igual às demais — diferente de barcode/pixKey (documento próprio
        // de cada ocorrência, nunca sobrescrito em lote).
        paymentOrigin: input.paymentOrigin,
      };

      // Um único UPDATE em lote (updateMany) + um único INSERT em lote pro
      // histórico, em vez de update()+auditLog.create() sequenciais por
      // ocorrência — evita N idas ao banco pra propagar a mesma edição.
      await deps.accountsPayableRepository.updateManyForSeries(
        siblingIds,
        siblingChanges,
      );

      // Lembrete replicado para as próximas pendentes, mantendo a mesma
      // distância do vencimento de cada uma (ou removido de todas, se a
      // data foi apagada). Ocorrência já enviada não muda (a data nova
      // não faria nada: o cron nunca reenvia).
      if (reminderChanged) {
        const offset =
          newReminderDate === null
            ? null
            : reminderOffsetDays(newReminderDate, input.dueDate);
        await deps.accountsPayableRepository.setReminderDates(
          futurePending
            .filter((sibling) => sibling.lastReminderSentAt === null)
            .map((sibling) => ({
              id: sibling.id,
              reminderDate:
                offset === null
                  ? null
                  : reminderDateForOccurrence(sibling.dueDate, offset),
            })),
        );
      }
      await prisma.auditLog.createMany({
        data: siblingIds.map((siblingId) => ({
          userId: updatedByUserId,
          entity: "AccountsPayable",
          entityId: siblingId,
          action: "UPDATE" as const,
          reason: "Alteração aplicada para recorrência.",
          after: reminderChanged
            ? { ...siblingChanges, reminderDateReplicated: true }
            : siblingChanges,
        })),
      });
    }
  }

  logger.info("Conta a pagar atualizada", {
    organizationId,
    accountsPayableId: id,
    scope: input.scope,
  });

  return updated;
}

function sameDay(a: Date | null, b: Date | null): boolean {
  if (a === null || b === null) return a === b;
  return a.getTime() === b.getTime();
}
