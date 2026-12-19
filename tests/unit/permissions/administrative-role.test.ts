import { describe, it, expect } from "vitest";
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  VISIBLE_ROLE_NAMES,
  getRoleLabel,
} from "@/core/permissions/roles-permissions";
import { mapRoleToRelatorioPerfil } from "@/core/permissions/relatorio-perfil";
import { RESTRICTED_PAYABLE_CATEGORY_IDS } from "@/core/permissions/restricted-payable-categories";
import { resolveAccountsPayableVisibility } from "@/features/accounts-payable/application/resolve-accounts-payable-visibility";

const administrative = ROLE_PERMISSIONS.ADMINISTRATIVE;

describe("Perfil Administrativo", () => {
  it("aparece no seletor de perfis com o rótulo em português", () => {
    expect(VISIBLE_ROLE_NAMES).toContain("ADMINISTRATIVE");
    expect(getRoleLabel("ADMINISTRATIVE")).toBe("Administrativo");
  });

  it("no Caixa tem exatamente as permissões da Recepcionista (sem estorno)", () => {
    const cash = (perms: string[]) =>
      perms.filter((p) => p.startsWith("cash")).sort();
    expect(cash(administrative)).toEqual(cash(ROLE_PERMISSIONS.SECRETARY));
    expect(administrative).not.toContain(PERMISSIONS.CASH_FLOW_REVERSE);
  });

  it("cadastra/edita Contas a Pagar mas não paga, não exclui e não tem visão completa", () => {
    expect(administrative).toContain(PERMISSIONS.PAYABLE_READ);
    expect(administrative).toContain(PERMISSIONS.PAYABLE_CREATE);
    expect(administrative).not.toContain(PERMISSIONS.PAYABLE_PAY);
    expect(administrative).not.toContain(PERMISSIONS.PAYABLE_DELETE);
    expect(administrative).not.toContain(PERMISSIONS.PAYABLE_READ_ALL);
  });

  it("na Tesouraria recebe sangria e confirma conferência, sem ajuste manual", () => {
    expect(administrative).toContain(PERMISSIONS.TREASURY_SANGRIA);
    expect(administrative).toContain(PERMISSIONS.TREASURY_CONFIRM_MOVEMENT);
    expect(administrative).not.toContain(
      PERMISSIONS.TREASURY_MANUAL_ADJUSTMENT,
    );
  });

  it("não acessa Dashboard/Relatórios, Usuários, Configurações nem o relatorio-exames", () => {
    expect(administrative).not.toContain(PERMISSIONS.DASHBOARD_READ);
    expect(administrative).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(administrative).not.toContain(
      PERMISSIONS.ORGANIZATION_SETTINGS_MANAGE,
    );
    expect(mapRoleToRelatorioPerfil(administrative)).toBeNull();
  });

  it("todo outro perfil que lê Contas a Pagar mantém a visão completa", () => {
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      if (role === "ADMINISTRATIVE") continue;
      if (perms.includes(PERMISSIONS.PAYABLE_READ)) {
        expect(perms, role).toContain(PERMISSIONS.PAYABLE_READ_ALL);
      }
    }
  });

  it("resolve visão OPEN_ONLY com as 3 categorias restritas", () => {
    expect(resolveAccountsPayableVisibility(administrative)).toEqual({
      kind: "OPEN_ONLY",
      excludedCategoryIds: RESTRICTED_PAYABLE_CATEGORY_IDS,
    });
    expect(RESTRICTED_PAYABLE_CATEGORY_IDS).toHaveLength(3);
    expect(resolveAccountsPayableVisibility(ROLE_PERMISSIONS.ADMIN)).toEqual({
      kind: "ALL",
    });
  });
});
