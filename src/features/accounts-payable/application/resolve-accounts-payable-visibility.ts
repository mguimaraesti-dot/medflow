import { PERMISSIONS } from "@/core/permissions/roles-permissions";
import { RESTRICTED_PAYABLE_CATEGORY_IDS } from "@/core/permissions/restricted-payable-categories";
import type { AccountsPayableVisibility } from "../domain/accounts-payable-visibility";

/** Sem `payable:read-all` → só contas em aberto e fora das categorias restritas. */
export function resolveAccountsPayableVisibility(
  permissions: readonly string[],
): AccountsPayableVisibility {
  if (permissions.includes(PERMISSIONS.PAYABLE_READ_ALL)) {
    return { kind: "ALL" };
  }
  return {
    kind: "OPEN_ONLY",
    excludedCategoryIds: RESTRICTED_PAYABLE_CATEGORY_IDS,
  };
}
