import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/core/permissions/rbac.middleware";
import { PERMISSIONS } from "@/core/permissions/roles-permissions";
import { handleApiError } from "@/core/errors/error-handler";
import { ForbiddenError } from "@/core/errors/domain-error";
import { generateRequestId } from "@/core/utils/request-id";
import { toAccountsPayableResponseDTO } from "@/features/accounts-payable/application/dtos/accounts-payable.response-dto";
import { cancelAccountsPayableSchema } from "@/features/accounts-payable/application/dtos/cancel-accounts-payable.dto";
import { cancelAccountsPayableUseCase } from "@/features/accounts-payable/application/cancel-accounts-payable.use-case";
import { PrismaAccountsPayableRepository } from "@/features/accounts-payable/infrastructure/prisma-accounts-payable.repository";
import { PrismaRecurringBillRepository } from "@/features/recurring-bills/infrastructure/prisma-recurring-bill.repository";
import { resolveAccountsPayableVisibility } from "@/features/accounts-payable/application/resolve-accounts-payable-visibility";
import { assertAccountsPayableVisibleUseCase } from "@/features/accounts-payable/application/assert-accounts-payable-visible.use-case";

const accountsPayableRepository = new PrismaAccountsPayableRepository();
const recurringBillRepository = new PrismaRecurringBillRepository();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = generateRequestId();

  try {
    const user = await requirePermission(PERMISSIONS.PAYABLE_PAY);
    if (!user.organizationId) {
      throw new ForbiddenError("cancelar conta sem organização vinculada");
    }
    const { id } = await params;

    // Perfil Administrativo: conta de categoria restrita (ou já paga/
    // cancelada) responde 404 — mesma barreira das demais rotas por id.
    await assertAccountsPayableVisibleUseCase(
      id,
      user.organizationId,
      resolveAccountsPayableVisibility(user.permissions),
      { accountsPayableRepository },
    );

    const body = await request.json().catch(() => ({}));
    const input = cancelAccountsPayableSchema.parse(body);

    const result = await cancelAccountsPayableUseCase(
      id,
      user.id,
      user.organizationId,
      { accountsPayableRepository, recurringBillRepository },
      input,
    );

    return NextResponse.json({ data: toAccountsPayableResponseDTO(result) });
  } catch (error) {
    return handleApiError(error, {
      requestId,
      route: "/api/accounts-payable/[id]/cancel",
      useCase: "cancelAccountsPayableUseCase",
    });
  }
}
