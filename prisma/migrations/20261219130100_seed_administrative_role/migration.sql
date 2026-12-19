-- Perfil Administrativo — parte 2 de 2. Rodar SÓ DEPOIS do deploy do
-- código que conhece 'ADMINISTRATIVE' estar confirmado no ar: o Prisma
-- Client antigo não conhece esse valor do enum e quebraria ao ler a
-- linha (ex.: lista de perfis da tela de Usuários).
--
-- Permissões = ROLE_PERMISSIONS.ADMINISTRATIVE em
-- src/core/permissions/roles-permissions.ts (fonte única): Caixa como a
-- Recepcionista, Contas a Pagar sem payable:read-all/pay/delete,
-- Tesouraria com sangria e conferência.
INSERT INTO "roles" ("id", "name", "description")
VALUES ('cmzsv7mc2dpqmeip5jy1hhg2u', 'ADMINISTRATIVE', 'Administrativo')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "_PermissionToRole" ("A", "B")
SELECT p."id", r."id"
FROM "permissions" p
JOIN "roles" r ON r."name" = 'ADMINISTRATIVE'
WHERE p."key" IN (
  'cashflow:create',
  'cashflow:read',
  'cash-register:open',
  'cash-register:close',
  'cash-register:reopen',
  'cash-register:read',
  'payable:create',
  'payable:read',
  'treasury:sangria',
  'treasury:confirm-movement'
)
ON CONFLICT DO NOTHING;
