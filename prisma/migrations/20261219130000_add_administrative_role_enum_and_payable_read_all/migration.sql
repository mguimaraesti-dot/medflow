-- Perfil Administrativo — parte 1 de 2 (ADITIVA: pode ir ANTES do deploy).
--
-- 1) Novo valor no enum RoleName. ADD VALUE é puramente aditivo — não
--    afeta linhas existentes nem o código antigo (nenhuma linha usa o
--    valor ainda; a linha em "roles" só é criada na parte 2).
-- 2) Nova permissão "payable:read-all" (visão completa de Contas a
--    Pagar: contas pagas/canceladas, categorias restritas, cadastros de
--    Beneficiários/Categorias) concedida a TODO perfil que já tem
--    "payable:read" — nenhum perfil existente perde nada. O código antigo
--    ignora a permissão; o código novo passa a exigi-la, por isso ela
--    precisa existir no banco ANTES do deploy (senão Admin/Gerente/
--    Diretor deixariam de ver contas pagas até a migration rodar).
ALTER TYPE "RoleName" ADD VALUE 'ADMINISTRATIVE';

INSERT INTO "permissions" ("id", "key")
VALUES ('cmnk0zii5k92na9hr1jiqp0fi', 'payable:read-all')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "_PermissionToRole" ("A", "B")
SELECT p."id", r."id"
FROM "permissions" p
JOIN "roles" r ON r."name" IN ('ADMIN', 'OWNER', 'FINANCE', 'ACCOUNTANT', 'DIRECTOR')
WHERE p."key" = 'payable:read-all'
ON CONFLICT DO NOTHING;
