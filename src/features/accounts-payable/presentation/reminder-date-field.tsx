"use client";

import type { UseFormRegisterReturn } from "react-hook-form";
import type { z } from "zod";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { todayDateOnlyBR } from "@/shared/lib/format";

/** Hoje no calendário de Brasília, no formato do `<input type="date">`. */
export function todayInputValue(): string {
  return todayDateOnlyBR().toISOString().slice(0, 10);
}

/**
 * Validação do lembrete no formulário (o backend valida de novo):
 * marcado exige data; nunca depois do vencimento; nunca antes de hoje
 * quando a data é nova (`originalReminderDate` = a que já estava salva,
 * pode ficar como está mesmo se já passou).
 */
export function reminderDateFormRefinement(
  values: {
    reminderEnabled: boolean;
    reminderDate: string;
    dueDate: string;
    originalReminderDate?: string;
  },
  ctx: z.RefinementCtx,
) {
  if (!values.reminderEnabled) return;
  if (!values.reminderDate) {
    ctx.addIssue({
      code: "custom",
      path: ["reminderDate"],
      message: "Informe a data do envio",
    });
    return;
  }
  if (values.dueDate && values.reminderDate > values.dueDate) {
    ctx.addIssue({
      code: "custom",
      path: ["reminderDate"],
      message: "A data do envio não pode ser depois do vencimento",
    });
    return;
  }
  if (
    values.reminderDate < todayInputValue() &&
    values.reminderDate !== values.originalReminderDate
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["reminderDate"],
      message: "A data do envio não pode ser antes de hoje",
    });
  }
}

export function ReminderDateField({
  id,
  dueDate,
  isRecurring,
  registration,
  error,
}: {
  id: string;
  dueDate: string;
  isRecurring: boolean;
  registration: UseFormRegisterReturn;
  error?: string;
}) {
  return (
    <>
      <Label htmlFor={id}>Data do envio</Label>
      <Input
        id={id}
        type="date"
        min={todayInputValue()}
        max={dueDate || undefined}
        {...registration}
      />
      <p className="text-muted-foreground text-xs">
        A mensagem é enviada uma única vez, nesse dia.
        {isRecurring &&
          " Nas próximas ocorrências, vale a mesma distância do vencimento."}
      </p>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </>
  );
}
