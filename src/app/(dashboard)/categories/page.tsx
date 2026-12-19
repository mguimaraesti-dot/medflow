import { redirect } from "next/navigation";
import { getSessionUser } from "@/core/auth/session";
import { PERMISSIONS } from "@/core/permissions/roles-permissions";
import { CategoriesScreen } from "@/features/categories/presentation/categories-screen";

export default async function CategoriesPage() {
  const user = await getSessionUser();
  // Mesmo critério da sidebar — perfis sem visão completa de Contas a
  // Pagar (Recepcionista, Administrativo) não acessam este cadastro.
  if (!(user?.permissions ?? []).includes(PERMISSIONS.PAYABLE_READ_ALL)) {
    redirect("/cash-flow");
  }
  const canCreate = (user?.permissions ?? []).includes(
    PERMISSIONS.PAYABLE_CREATE,
  );

  return <CategoriesScreen canCreate={canCreate} />;
}
