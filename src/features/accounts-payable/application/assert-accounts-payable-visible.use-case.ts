import { NotFoundError } from "@/core/errors/domain-error";
import type { AccountsPayableRepository } from "../domain/accounts-payable.repository";
import {
  isAccountsPayableVisible,
  type AccountsPayableVisibility,
} from "../domain/accounts-payable-visibility";

interface Deps {
  accountsPayableRepository: AccountsPayableRepository;
}

/**
 * Barreira de leitura por id (anexos, auditoria) para quem não tem a
 * visão completa: conta paga/cancelada ou de categoria restrita responde
 * 404 — mesmo efeito de não existir, sem confirmar que existe. Visão
 * completa (`ALL`) não consulta nada; o próprio use case seguinte já
 * valida organização/existência como sempre fez.
 */
export async function assertAccountsPayableVisibleUseCase(
  id: string,
  organizationId: string,
  visibility: AccountsPayableVisibility,
  deps: Deps,
): Promise<void> {
  if (visibility.kind === "ALL") return;

  const payable = await deps.accountsPayableRepository.findById(id);
  if (
    !payable ||
    payable.organizationId !== organizationId ||
    !isAccountsPayableVisible(payable, visibility)
  ) {
    throw new NotFoundError("Conta a pagar", id);
  }
}
