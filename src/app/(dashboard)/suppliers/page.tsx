import { redirect } from "next/navigation";
import { getSessionUser } from "@/core/auth/session";
import { PERMISSIONS } from "@/core/permissions/roles-permissions";
import { SuppliersScreen } from "@/features/suppliers/presentation/suppliers-screen";

export default async function SuppliersPage() {
  const user = await getSessionUser();
  // Mesmo critério da sidebar — perfis sem visão completa de Contas a
  // Pagar (Recepcionista, Administrativo) não acessam este cadastro.
  if (!(user?.permissions ?? []).includes(PERMISSIONS.PAYABLE_READ_ALL)) {
    redirect("/cash-flow");
  }
  const canCreate = (user?.permissions ?? []).includes(
    PERMISSIONS.PAYABLE_CREATE,
  );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Beneficiários</h1>
      <SuppliersScreen canCreate={canCreate} />
    </div>
  );
}
