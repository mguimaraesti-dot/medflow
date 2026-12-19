import { describe, it, expect, vi } from "vitest";
import { Prisma } from "@prisma/client";
import {
  isAccountsPayableVisible,
  isCategoryAllowed,
  type AccountsPayableVisibility,
} from "@/features/accounts-payable/domain/accounts-payable-visibility";
import { assertAccountsPayableVisibleUseCase } from "@/features/accounts-payable/application/assert-accounts-payable-visible.use-case";
import { updateAccountsPayableUseCase } from "@/features/accounts-payable/application/update-accounts-payable.use-case";
import { createAccountsPayableUseCase } from "@/features/accounts-payable/application/create-accounts-payable.use-case";
import { listAccountsPayableUseCase } from "@/features/accounts-payable/application/list-accounts-payable.use-case";
import { ForbiddenError, NotFoundError } from "@/core/errors/domain-error";
import type { AccountsPayableRepository } from "@/features/accounts-payable/domain/accounts-payable.repository";

vi.mock("@/core/database/prisma.client", () => ({
  prisma: { auditLog: { create: vi.fn(), createMany: vi.fn() } },
}));

const restricted: AccountsPayableVisibility = {
  kind: "OPEN_ONLY",
  excludedCategoryIds: ["cat-salario"],
};

function buildPayable(overrides: Record<string, unknown> = {}) {
  return {
    id: "payable-1",
    organizationId: "org-1",
    status: "PENDING",
    supplierId: "supplier-1",
    categoryId: "cat-luz",
    description: "Conta de luz",
    amount: new Prisma.Decimal("100.00"),
    dueDate: new Date("2026-12-30T00:00:00.000Z"),
    recurringBillId: null,
    occurrenceNumber: null,
    ...overrides,
  };
}

const updateInput = {
  supplierId: "supplier-1",
  categoryId: "cat-luz",
  description: "Conta de luz",
  amount: 120,
  dueDate: new Date("2026-12-30T00:00:00.000Z"),
  paymentOrigin: "BANCO" as const,
  scope: "SINGLE" as const,
  reminderEnabled: true,
  reminderDaysBefore: 5,
};

describe("visibilidade de Contas a Pagar (perfil Administrativo)", () => {
  it("visão completa enxerga tudo", () => {
    expect(
      isAccountsPayableVisible(
        { status: "PAID", categoryId: "cat-salario" },
        { kind: "ALL" },
      ),
    ).toBe(true);
  });

  it("OPEN_ONLY esconde pagas, canceladas e categorias restritas", () => {
    expect(
      isAccountsPayableVisible(
        { status: "PENDING", categoryId: "cat-luz" },
        restricted,
      ),
    ).toBe(true);
    expect(
      isAccountsPayableVisible(
        { status: "PAID", categoryId: "cat-luz" },
        restricted,
      ),
    ).toBe(false);
    expect(
      isAccountsPayableVisible(
        { status: "CANCELLED", categoryId: "cat-luz" },
        restricted,
      ),
    ).toBe(false);
    expect(
      isAccountsPayableVisible(
        { status: "PENDING", categoryId: "cat-salario" },
        restricted,
      ),
    ).toBe(false);
    expect(isCategoryAllowed("cat-salario", restricted)).toBe(false);
  });

  it("assert responde 404 para conta paga e não consulta nada na visão completa", async () => {
    const findById = vi
      .fn()
      .mockResolvedValue(buildPayable({ status: "PAID" }));
    const deps = {
      accountsPayableRepository: {
        findById,
      } as unknown as AccountsPayableRepository,
    };

    await expect(
      assertAccountsPayableVisibleUseCase(
        "payable-1",
        "org-1",
        restricted,
        deps,
      ),
    ).rejects.toThrow(NotFoundError);

    findById.mockClear();
    await assertAccountsPayableVisibleUseCase(
      "payable-1",
      "org-1",
      { kind: "ALL" },
      deps,
    );
    expect(findById).not.toHaveBeenCalled();
  });

  it("listagem repassa a visibilidade pro repositório", async () => {
    const list = vi.fn().mockResolvedValue({ items: [], total: 0 });
    await listAccountsPayableUseCase(
      { page: 1, pageSize: 20 },
      "org-1",
      {
        accountsPayableRepository: {
          list,
        } as unknown as AccountsPayableRepository,
      },
      restricted,
    );
    expect(list.mock.calls[0][0]).toMatchObject({ visibility: restricted });
  });

  it("edição de conta de categoria restrita responde 404", async () => {
    const accountsPayableRepository = {
      findById: vi
        .fn()
        .mockResolvedValue(buildPayable({ categoryId: "cat-salario" })),
      update: vi.fn(),
    } as unknown as AccountsPayableRepository;

    await expect(
      updateAccountsPayableUseCase(
        "payable-1",
        updateInput,
        "user-1",
        "org-1",
        { accountsPayableRepository },
        restricted,
      ),
    ).rejects.toThrow(NotFoundError);
    expect(accountsPayableRepository.update).not.toHaveBeenCalled();
  });

  it("edição não pode mover a conta para uma categoria restrita", async () => {
    const accountsPayableRepository = {
      findById: vi.fn().mockResolvedValue(buildPayable()),
      update: vi.fn(),
    } as unknown as AccountsPayableRepository;

    await expect(
      updateAccountsPayableUseCase(
        "payable-1",
        { ...updateInput, categoryId: "cat-salario" },
        "user-1",
        "org-1",
        { accountsPayableRepository },
        restricted,
      ),
    ).rejects.toThrow(ForbiddenError);
    expect(accountsPayableRepository.update).not.toHaveBeenCalled();
  });

  it("cadastro em categoria restrita é recusado", async () => {
    const accountsPayableRepository = {
      create: vi.fn(),
    } as unknown as AccountsPayableRepository;

    await expect(
      createAccountsPayableUseCase(
        {
          supplierId: "supplier-1",
          categoryId: "cat-salario",
          description: "Salário",
          amount: 3000,
          dueDate: new Date("2026-12-30T00:00:00.000Z"),
          paymentOrigin: "BANCO",
        } as never,
        "user-1",
        "org-1",
        { accountsPayableRepository },
        restricted,
      ),
    ).rejects.toThrow(ForbiddenError);
    expect(accountsPayableRepository.create).not.toHaveBeenCalled();
  });
});
