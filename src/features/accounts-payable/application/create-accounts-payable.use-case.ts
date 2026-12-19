import { prisma } from "@/core/database/prisma.client";
import { logger } from "@/core/logger/logger";
import type { AccountsPayableRepository } from "../domain/accounts-payable.repository";
import type { AccountsPayable } from "../domain/accounts-payable.entity";
import type { CreateAccountsPayableInput } from "./dtos/create-accounts-payable.dto";
import { ForbiddenError } from "@/core/errors/domain-error";
import {
  FULL_ACCOUNTS_PAYABLE_VISIBILITY,
  isCategoryAllowed,
  type AccountsPayableVisibility,
} from "../domain/accounts-payable-visibility";
import { InvalidReminderDateError } from "@/core/errors/domain-error";
import { todayDateOnlyBR } from "@/shared/lib/format";
import { validateReminderDate } from "../domain/reminder-schedule";

interface Deps {
  accountsPayableRepository: AccountsPayableRepository;
}

export async function createAccountsPayableUseCase(
  input: CreateAccountsPayableInput,
  createdByUserId: string,
  organizationId: string,
  deps: Deps,
  visibility: AccountsPayableVisibility = FULL_ACCOUNTS_PAYABLE_VISIBILITY,
): Promise<AccountsPayable> {
  if (!isCategoryAllowed(input.categoryId, visibility)) {
    throw new ForbiddenError("usar esta categoria em contas a pagar");
  }
  const reminderProblem = validateReminderDate(
    input.reminderDate ?? null,
    input.dueDate,
    todayDateOnlyBR(),
  );
  if (reminderProblem) {
    throw new InvalidReminderDateError(reminderProblem);
  }

  const payable = await deps.accountsPayableRepository.create({
    organizationId,
    supplierId: input.supplierId,
    categoryId: input.categoryId,
    description: input.description,
    amount: input.amount.toFixed(2),
    dueDate: input.dueDate,
    barcode: input.barcode,
    digitableLine: input.digitableLine,
    pixKey: input.pixKey,
    qrCodeUrl: input.qrCodeUrl,
    boletoPdfUrl: input.boletoPdfUrl,
    paymentOrigin: input.paymentOrigin,
    recurringBillId: input.recurringBillId,
    createdByUserId,
    reminderDate: input.reminderDate ?? null,
  });

  await prisma.auditLog.create({
    data: {
      userId: createdByUserId,
      entity: "AccountsPayable",
      entityId: payable.id,
      action: "CREATE",
      after: {
        description: payable.description,
        amount: input.amount.toFixed(2),
      },
    },
  });

  logger.info("Conta a pagar criada", {
    organizationId,
    accountsPayableId: payable.id,
  });

  return payable;
}
