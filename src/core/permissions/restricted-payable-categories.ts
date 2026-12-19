/**
 * Categorias de Contas a Pagar escondidas de quem não tem
 * `payable:read-all` (perfil Administrativo) — Salários, Salário +
 * beneficio, Freelancer e Repasse. Lista fixa por ID (decisão explícita do
 * pedido: renomear a categoria não muda nada; incluir/remover uma
 * categoria da restrição exige alterar este arquivo).
 *
 * IDs da organização Clínica MAE em produção. O filtro é aplicado no
 * backend (listagem, resumo, detalhe, anexos, auditoria, recorrências,
 * cadastro e edição) — a tela só reflete.
 */
export const RESTRICTED_PAYABLE_CATEGORY_IDS: readonly string[] = [
  "cms3gxw4z001bs59kak2pdajv", // Salários
  "cmrm36np20007ky04df9i4iez", // Salário + beneficio
  "cmrlz6s210001jo04nw584413", // Freelancer
  "cmrjkmnlm0003jy04zndkgwc4", // Repasse
];
