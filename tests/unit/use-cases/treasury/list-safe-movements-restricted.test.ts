import { describe, it, expect, vi } from "vitest";
import { listSafeMovementsUseCase } from "@/features/treasury/application/list-safe-movements.use-case";
import type { SafeMovementRepository } from "@/features/treasury/domain/safe-movement.repository";

describe("listSafeMovementsUseCase — categorias restritas (perfil Administrativo)", () => {
  function setup() {
    const list = vi.fn().mockResolvedValue({ items: [], total: 0 });
    return {
      list,
      deps: {
        safeMovementRepository: { list } as unknown as SafeMovementRepository,
      },
    };
  }

  it("repassa as categorias a esconder pro repositório", async () => {
    const { list, deps } = setup();
    await listSafeMovementsUseCase(
      { page: 1, pageSize: 20 } as never,
      "org-1",
      deps,
      ["cat-salario"],
    );
    expect(list.mock.calls[0][0]).toMatchObject({
      organizationId: "org-1",
      excludedAccountsPayableCategoryIds: ["cat-salario"],
    });
  });

  it("visão completa não esconde nada", async () => {
    const { list, deps } = setup();
    await listSafeMovementsUseCase(
      { page: 1, pageSize: 20 } as never,
      "org-1",
      deps,
    );
    expect(list.mock.calls[0][0].excludedAccountsPayableCategoryIds).toEqual(
      [],
    );
  });
});
