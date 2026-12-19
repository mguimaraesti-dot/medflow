/**
 * Catálogo de permissões do MedFlow.
 *
 * Este é o único lugar do projeto onde a relação Role -> Permission é
 * declarada. O seed usa este arquivo para popular o banco; o
 * rbac.middleware (Task 4) vai usar o mesmo arquivo para checar
 * autorização em runtime. Evita ter a mesma regra duplicada em dois
 * lugares (Coding Standards, item de DRY).
 */

export const PERMISSIONS = {
  CASH_FLOW_CREATE: "cashflow:create",
  CASH_FLOW_REVERSE: "cashflow:reverse",
  CASH_FLOW_READ: "cashflow:read",

  CASH_REGISTER_OPEN: "cash-register:open",
  CASH_REGISTER_CLOSE: "cash-register:close",
  CASH_REGISTER_REOPEN: "cash-register:reopen",
  CASH_REGISTER_READ: "cash-register:read",

  PAYABLE_CREATE: "payable:create",
  PAYABLE_PAY: "payable:pay",
  PAYABLE_READ: "payable:read",
  /** Excluir (soft delete) e restaurar contas — exclusivo de Administrador. */
  PAYABLE_DELETE: "payable:delete",
  /**
   * Visão completa de Contas a Pagar: contas pagas/canceladas, as
   * categorias restritas (`RESTRICTED_PAYABLE_CATEGORY_IDS`) e os
   * cadastros de apoio (Beneficiários, Categorias). Quem tem só
   * `payable:read` sem esta (perfil Administrativo) enxerga apenas
   * contas em aberto (pendentes/vencidas) fora das categorias restritas
   * — filtro aplicado no backend (ver `accounts-payable-visibility.ts`).
   */
  PAYABLE_READ_ALL: "payable:read-all",

  TREASURY_SANGRIA: "treasury:sangria",
  TREASURY_MANUAL_ADJUSTMENT: "treasury:manual-adjustment",
  /** Confirma ou cancela a conferência gerencial do fechamento de caixa (CASH_REGISTER_HANDOFF pendente) — nunca Secretária. */
  TREASURY_CONFIRM_MOVEMENT: "treasury:confirm-movement",

  USERS_MANAGE: "users:manage",

  DASHBOARD_READ: "dashboard:read",

  /** Configurações da organização (ex: WhatsApp da clínica) — mesmo nível de USERS_MANAGE (Admin/Gerente). */
  ORGANIZATION_SETTINGS_MANAGE: "organization-settings:manage",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Mapeamento Role -> Permissions, conforme decidido em
 * docs/sprints/MedFlow-Sprint1-Revisada.md (US03 a US08), com o ajuste
 * de autonomia da Secretária no ciclo do caixa (decisão explícita do
 * usuário — dupla conferência do Motor de Tesouraria removida):
 * - Secretária só acessa o módulo de Caixa Recepção — abre/fecha/reabre
 *   o caixa (reabertura sempre com justificativa obrigatória) e lança
 *   entradas/saídas, mas não confirma pagamento, não estorna
 *   lançamentos e não enxerga nenhum outro módulo (Contas a Pagar,
 *   Dashboard, Tesouraria, Relatórios etc.) — decisão explícita do
 *   pedido de Gestão de Acessos: "acesso SOMENTE aos módulos de Caixa
 *   e Recepção".
 * - Financeiro/Proprietário lançam, estornam, fecham caixa e confirmam
 *   pagamento.
 * - Admin gerencia usuários e também pode reabrir o caixa.
 * - Contador só lê (relatórios, Sprint 3).
 * - Proprietário (Gerente, na Gestão de Acessos) também gerencia
 *   usuários — mapeamento explícito do pedido de Gestão de Acessos:
 *   "Gerente" cria/edita usuários e vê relatórios, sem as funções de
 *   manutenção do sistema que só o Admin tem. Também tem
 *   TREASURY_MANUAL_ADJUSTMENT (Retirada do Cofre e Ajuste Manual na
 *   Tesouraria) — decisão explícita: só Admin tinha essa permissão
 *   antes, deixando Gerente sem ver esses dois botões por engano.
 * - Diretor: só leitura em todos os módulos (Caixa Recepção, Contas a
 *   Pagar, Tesouraria, Dashboard) + geração/exportação de relatórios
 *   — pedido explícito: "Nenhuma outra escrita — não pode criar,
 *   editar, excluir, dar baixa em conta, marcar pagamento, nada".
 *   Por isso NENHUMA permissão de escrita (CREATE/REVERSE/PAY/DELETE/
 *   OPEN/CLOSE/REOPEN/TREASURY_*) entra aqui, e também não
 *   USERS_MANAGE nem ORGANIZATION_SETTINGS_MANAGE — pedido explícito:
 *   "Sem acesso a Configurações e Usuários". A geração de relatório em
 *   si não grava nenhum registro de auditoria/histórico hoje (rotas em
 *   `/api/reports/status-report-*` só leem do banco), então não existe
 *   nenhuma escrita "consequência de consultar" pra liberar à parte.
 * - Administrativo: acesso SOMENTE a Caixa Recepção, Contas a Pagar e
 *   Tesouraria (pedido explícito). Caixa igual à Recepcionista (abre,
 *   fecha, reabre, lança — sem estornar). Tesouraria: vê, recebe
 *   sangria e confirma/rejeita a conferência do fechamento — sem
 *   Ajuste Manual/Retirada. Contas a Pagar: cadastra e edita contas
 *   (e cadastra beneficiário pelo atalho do formulário), mas sem
 *   `PAYABLE_READ_ALL` — não vê contas pagas/canceladas nem as
 *   categorias Salários, Salário + beneficio, Freelancer e Repasse.
 *   Confirma pagamento, cancela e envia lembrete de WhatsApp
 *   (`PAYABLE_PAY`, pedido explícito) — sempre só nas contas que enxerga
 *   (as rotas por id aplicam a mesma barreira de visibilidade). Não
 *   exclui (sem `PAYABLE_DELETE`). Sem DASHBOARD_READ
 *   → sem Dashboard/Relatórios e sem acesso ao relatorio-exames.
 */
export const ROLE_PERMISSIONS: Record<
  | "ADMIN"
  | "OWNER"
  | "SECRETARY"
  | "FINANCE"
  | "ACCOUNTANT"
  | "DIRECTOR"
  | "ADMINISTRATIVE",
  PermissionKey[]
> = {
  ADMIN: [
    PERMISSIONS.CASH_FLOW_CREATE,
    PERMISSIONS.CASH_FLOW_REVERSE,
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_OPEN,
    PERMISSIONS.CASH_REGISTER_CLOSE,
    PERMISSIONS.CASH_REGISTER_REOPEN,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_CREATE,
    PERMISSIONS.PAYABLE_PAY,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_READ_ALL,
    PERMISSIONS.PAYABLE_DELETE,
    PERMISSIONS.TREASURY_SANGRIA,
    PERMISSIONS.TREASURY_MANUAL_ADJUSTMENT,
    PERMISSIONS.TREASURY_CONFIRM_MOVEMENT,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.ORGANIZATION_SETTINGS_MANAGE,
  ],
  OWNER: [
    PERMISSIONS.CASH_FLOW_CREATE,
    PERMISSIONS.CASH_FLOW_REVERSE,
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_OPEN,
    PERMISSIONS.CASH_REGISTER_CLOSE,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_CREATE,
    PERMISSIONS.PAYABLE_PAY,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_READ_ALL,
    PERMISSIONS.TREASURY_SANGRIA,
    PERMISSIONS.TREASURY_MANUAL_ADJUSTMENT,
    PERMISSIONS.TREASURY_CONFIRM_MOVEMENT,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.ORGANIZATION_SETTINGS_MANAGE,
  ],
  FINANCE: [
    PERMISSIONS.CASH_FLOW_CREATE,
    PERMISSIONS.CASH_FLOW_REVERSE,
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_OPEN,
    PERMISSIONS.CASH_REGISTER_CLOSE,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_CREATE,
    PERMISSIONS.PAYABLE_PAY,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_READ_ALL,
    PERMISSIONS.TREASURY_SANGRIA,
    PERMISSIONS.TREASURY_CONFIRM_MOVEMENT,
    PERMISSIONS.DASHBOARD_READ,
  ],
  /** Só o módulo de Caixa Recepção — nunca ganha PAYABLE_, DASHBOARD_READ, TREASURY_ ou USERS_MANAGE. */
  SECRETARY: [
    PERMISSIONS.CASH_FLOW_CREATE,
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_OPEN,
    PERMISSIONS.CASH_REGISTER_CLOSE,
    PERMISSIONS.CASH_REGISTER_REOPEN,
    PERMISSIONS.CASH_REGISTER_READ,
  ],
  ACCOUNTANT: [
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_READ_ALL,
    PERMISSIONS.DASHBOARD_READ,
  ],
  /** Só leitura + relatórios — ver comentário acima do tipo. Lista curta de propósito. */
  DIRECTOR: [
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_READ_ALL,
    PERMISSIONS.DASHBOARD_READ,
  ],
  /** Caixa (como Recepcionista) + Contas a Pagar restrito + Tesouraria operacional — ver comentário acima do tipo. Nunca ganha PAYABLE_READ_ALL. */
  ADMINISTRATIVE: [
    PERMISSIONS.CASH_FLOW_CREATE,
    PERMISSIONS.CASH_FLOW_READ,
    PERMISSIONS.CASH_REGISTER_OPEN,
    PERMISSIONS.CASH_REGISTER_CLOSE,
    PERMISSIONS.CASH_REGISTER_REOPEN,
    PERMISSIONS.CASH_REGISTER_READ,
    PERMISSIONS.PAYABLE_CREATE,
    PERMISSIONS.PAYABLE_READ,
    PERMISSIONS.PAYABLE_PAY,
    PERMISSIONS.TREASURY_SANGRIA,
    PERMISSIONS.TREASURY_CONFIRM_MOVEMENT,
  ],
};

/**
 * Rótulo em português exibido ao usuário (Gestão de Acessos, sidebar)
 * — nunca usado para autorização, só apresentação. Os 5 perfis
 * continuam existindo no banco (`RoleName`); isso não os renomeia,
 * só troca o texto mostrado. Perfis fora de `VISIBLE_ROLE_NAMES` não
 * têm rótulo aqui de propósito — não aparecem no seletor da tela de
 * Usuários (pedido explícito: "os demais ocultar").
 */
const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  OWNER: "Gerente",
  SECRETARY: "Recepcionista",
  DIRECTOR: "Diretor",
  ADMINISTRATIVE: "Administrativo",
};

export function getRoleLabel(roleName: string): string {
  return ROLE_LABELS[roleName] ?? roleName;
}

/** Únicos perfis oferecidos no seletor de "Novo Usuário"/"Editar Usuário" — Financeiro e Contador continuam existindo (usuários antigos mantêm o perfil), só saem da lista de escolha. */
export const VISIBLE_ROLE_NAMES = [
  "ADMIN",
  "OWNER",
  "SECRETARY",
  "DIRECTOR",
  "ADMINISTRATIVE",
] as const;

/**
 * A sidebar usa isto pra decidir se mostra os módulos "administrativos"
 * sem permissão própria dedicada (Categorias, Relatórios,
 * Configurações — hoje sem `requirePermission` específico ou cobertos
 * só por `cashflow:read`/`cash-register:read`, as mesmas que a
 * Secretária já precisa pro Caixa Recepção). Sem isso, checar só essas
 * duas permissões deixaria a Secretária ver módulos que o pedido de
 * Gestão de Acessos deixa explícito que ela não deve acessar.
 */
export function hasBroaderThanCashRegisterAccess(
  permissions: string[],
): boolean {
  return permissions.some(
    (permission) =>
      permission === PERMISSIONS.DASHBOARD_READ ||
      permission === PERMISSIONS.PAYABLE_READ ||
      permission.startsWith("treasury:"),
  );
}
