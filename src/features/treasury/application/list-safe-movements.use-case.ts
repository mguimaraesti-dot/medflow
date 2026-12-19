import type { PaginatedResult } from "@/shared/lib/pagination";
import type { SafeMovementRepository } from "../domain/safe-movement.repository";
import type { SafeMovement } from "../domain/safe-movement.entity";
import type { ListSafeMovementsInput } from "./dtos/list-safe-movements.dto";

interface Deps {
  safeMovementRepository: SafeMovementRepository;
}

export async function listSafeMovementsUseCase(
  input: ListSafeMovementsInput,
  organizationId: string,
  deps: Deps,
  /** Categorias de Contas a Pagar cujos pagamentos o usuário não vê (perfil Administrativo). */
  excludedAccountsPayableCategoryIds: readonly string[] = [],
): Promise<PaginatedResult<SafeMovement>> {
  return deps.safeMovementRepository.list(
    {
      organizationId,
      types: input.types,
      status: input.status,
      search: input.search,
      createdAtFrom: input.createdAtFrom,
      createdAtTo: input.createdAtTo,
      excludedAccountsPayableCategoryIds,
    },
    { page: input.page, pageSize: input.pageSize },
  );
}
