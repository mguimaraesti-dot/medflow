/**
 * Até onde um usuário enxerga Contas a Pagar.
 *
 * - `ALL`: visão completa (todo perfil com `payable:read-all`).
 * - `OPEN_ONLY`: só contas em aberto (status PENDING — pendentes e
 *   vencidas, já que OVERDUE nunca é persistido) e fora das categorias
 *   restritas. Perfil Administrativo: não vê contas pagas/canceladas
 *   nem as categorias de `RESTRICTED_PAYABLE_CATEGORY_IDS`.
 *
 * TypeScript puro — quem monta o valor a partir das permissões é
 * `application/resolve-accounts-payable-visibility.ts`.
 */
export type AccountsPayableVisibility =
  | { kind: "ALL" }
  | { kind: "OPEN_ONLY"; excludedCategoryIds: readonly string[] };

export const FULL_ACCOUNTS_PAYABLE_VISIBILITY: AccountsPayableVisibility = {
  kind: "ALL",
};

export function isAccountsPayableVisible(
  payable: { status: string; categoryId: string },
  visibility: AccountsPayableVisibility,
): boolean {
  if (visibility.kind === "ALL") return true;
  return (
    payable.status === "PENDING" &&
    !visibility.excludedCategoryIds.includes(payable.categoryId)
  );
}

export function isCategoryAllowed(
  categoryId: string,
  visibility: AccountsPayableVisibility,
): boolean {
  if (visibility.kind === "ALL") return true;
  return !visibility.excludedCategoryIds.includes(categoryId);
}
