-- Perfil Administrativo passa a confirmar pagamento, cancelar e enviar
-- lembrete de WhatsApp (payable:pay) — sempre só nas contas que enxerga.
-- Rodar SÓ DEPOIS do deploy do código que aplica a barreira de
-- visibilidade nas rotas pay/cancel/send-whatsapp-reminder (antes disso,
-- a permissão abriria essas rotas também para as categorias restritas).
INSERT INTO "_PermissionToRole" ("A", "B")
SELECT p."id", r."id"
FROM "permissions" p
JOIN "roles" r ON r."name" = 'ADMINISTRATIVE'
WHERE p."key" = 'payable:pay'
ON CONFLICT DO NOTHING;
