"use client";

import {
  AccountsPayableForm,
  type AccountsPayableFormValues,
} from "./accounts-payable-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

export function AccountsPayableFormDialog({
  open,
  onOpenChange,
  initialValues,
  hiddenCategoryIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValues?: Partial<AccountsPayableFormValues>;
  hiddenCategoryIds?: readonly string[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] gap-2 overflow-y-auto p-3 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nova conta a pagar</DialogTitle>
        </DialogHeader>
        {/* Remonta a cada abertura — garante defaultValues frescos (útil pro "Duplicar"). */}
        {open && (
          <AccountsPayableForm
            initialValues={initialValues}
            hiddenCategoryIds={hiddenCategoryIds}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
