"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { createAccountsPayableSchema } from "../application/dtos/create-accounts-payable.dto";
import { useCreateAccountsPayable } from "./use-create-accounts-payable";
import { useUploadAccountsPayableAttachment } from "./use-upload-accounts-payable-attachment";
import { SupplierCombobox } from "@/shared/components/supplier-combobox";
import { CategoryCombobox } from "@/shared/components/category-combobox";
import { useCategories } from "@/features/categories/presentation/use-categories";
import { ApiError } from "@/shared/lib/api-client";
import { CurrencyInput } from "@/shared/components/currency-input";
import { FileDropZone } from "@/shared/components/file-drop-zone";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { Textarea } from "@/shared/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import type { RecurrenceInput } from "../application/dtos/create-accounts-payable.dto";
import {
  ReminderDateField,
  reminderDateFormRefinement,
} from "./reminder-date-field";

// Formulário usa <input type="date"> (string) em vez de z.coerce.date()
// direto — evita o mesmo problema de tipo `unknown` já resolvido no
// formulário de lançamento do Fluxo de Caixa (Task 5B). `paymentOrigin`
// perde o `.default()` aqui (o `emptyFormValues`/RHF já cobre o valor
// inicial) — combinar resolver do zod com campo `.default()` faz o tipo de
// entrada do Resolver divergir do tipo de saída usado no `useForm`.
const accountsPayableFormSchema = createAccountsPayableSchema
  .extend({
    dueDate: z.string().min(1, "Informe o vencimento"),
    paymentOrigin: z.enum(["BANCO", "COFRE"]),
    // Só no formulário: marca/desmarca o lembrete. Desmarcado = sem
    // lembrete (a data é descartada). Marcado = data obrigatória.
    reminderEnabled: z.boolean(),
    reminderDate: z.string(),
  })
  .superRefine(reminderDateFormRefinement);
export type AccountsPayableFormValues = z.infer<
  typeof accountsPayableFormSchema
>;

const emptyFormValues: AccountsPayableFormValues = {
  supplierId: "",
  categoryId: "",
  description: "",
  amount: 0,
  dueDate: "",
  barcode: "",
  digitableLine: "",
  pixKey: "",
  qrCodeUrl: "",
  boletoPdfUrl: "",
  paymentOrigin: "BANCO",
  reminderEnabled: false,
  reminderDate: "",
};

type Periodicity = RecurrenceInput["periodicity"];
type RecurrenceEnd = "UNLIMITED" | "AFTER_COUNT";

const PERIODICITY_LABEL: Record<Periodicity, string> = {
  MONTHLY: "Mensal",
  BIWEEKLY: "Quinzenal",
  WEEKLY: "Semanal",
  YEARLY: "Anual",
};

/**
 * Um único Card com seções separadas por divisor (Sprint 07) — 3 Cards
 * com header próprio (Sprint 06) consumiam espaço vertical demais e
 * geravam rolagem em 1366x768. `initialValues` é usado pelo "Duplicar"
 * (pré-preenche fornecedor/categoria/valor/descrição, mas não o
 * vencimento — o usuário escolhe uma nova data).
 */
export function AccountsPayableForm({
  onSuccess,
  onCancel,
  initialValues,
  hiddenCategoryIds,
}: {
  onSuccess?: () => void;
  onCancel?: () => void;
  initialValues?: Partial<AccountsPayableFormValues>;
  /** Categorias que o usuário não pode usar (perfil Administrativo) — o backend também recusa. */
  hiddenCategoryIds?: readonly string[];
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [periodicity, setPeriodicity] = useState<Periodicity>("MONTHLY");
  const [recurrenceEnd, setRecurrenceEnd] =
    useState<RecurrenceEnd>("UNLIMITED");
  const [occurrenceCount, setOccurrenceCount] = useState("12");
  const [attachments, setAttachments] = useState<File[]>([]);
  const createAccountsPayable = useCreateAccountsPayable();
  const uploadAttachment = useUploadAccountsPayableAttachment();
  const { data: allCategories } = useCategories("OUT");
  const categories = hiddenCategoryIds
    ? allCategories?.filter(
        (category) => !hiddenCategoryIds.includes(category.id),
      )
    : allCategories;

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<AccountsPayableFormValues>({
    resolver: zodResolver(accountsPayableFormSchema),
    defaultValues: { ...emptyFormValues, ...initialValues },
  });
  const reminderEnabled = watch("reminderEnabled");
  const dueDateValue = watch("dueDate");

  async function onSubmit(values: AccountsPayableFormValues) {
    setServerError(null);
    try {
      const maxOccurrences =
        recurrenceEnd === "AFTER_COUNT"
          ? Number.parseInt(occurrenceCount, 10)
          : undefined;

      // Documentos só podem ser enviados depois da conta existir (o upload
      // precisa de um accountsPayableId válido pra vincular no Drive) — o
      // upload nunca entra no mesmo payload de criação.
      const { reminderEnabled: withReminder, ...payload } = values;
      const created = await createAccountsPayable.mutateAsync({
        ...payload,
        dueDate: new Date(values.dueDate),
        reminderDate:
          withReminder && values.reminderDate
            ? new Date(values.reminderDate)
            : null,
        recurrence: isRecurring ? { periodicity, maxOccurrences } : undefined,
      });

      let attachmentError: string | null = null;
      if (attachments.length > 0) {
        try {
          await uploadAttachment.mutateAsync({
            accountsPayableId: created.id,
            files: attachments,
          });
        } catch (uploadErr) {
          attachmentError =
            uploadErr instanceof ApiError
              ? uploadErr.message
              : "Não foi possível enviar o(s) anexo(s).";
        }
      }

      reset(emptyFormValues);
      setIsRecurring(false);
      setPeriodicity("MONTHLY");
      setRecurrenceEnd("UNLIMITED");
      setOccurrenceCount("12");
      setAttachments([]);
      toast.success(
        isRecurring
          ? "Conta recorrente cadastrada."
          : "Conta a pagar cadastrada.",
      );
      // A conta em si foi criada com sucesso — a falha no anexo é
      // reportada à parte (nunca em silêncio) e não desfaz o cadastro.
      if (attachmentError) {
        toast.error(
          `Conta cadastrada, mas o anexo não foi enviado: ${attachmentError} Abra a conta em Contas a Pagar e tente anexar novamente pela aba Documentos.`,
        );
      }
      onSuccess?.();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Não foi possível cadastrar a conta.";
      setServerError(message);
      toast.error(message);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <Card>
        <CardContent className="space-y-2 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="supplierId">Beneficiário</Label>
              <Controller
                control={control}
                name="supplierId"
                render={({ field }) => (
                  <SupplierCombobox
                    id="supplierId"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              {errors.supplierId && (
                <p className="text-destructive text-sm">
                  {errors.supplierId.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="categoryId">Categoria</Label>
              <Controller
                control={control}
                name="categoryId"
                render={({ field }) => (
                  <CategoryCombobox
                    id="categoryId"
                    categories={categories}
                    type="OUT"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              {errors.categoryId && (
                <p className="text-destructive text-sm">
                  {errors.categoryId.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">Valor</Label>
              <Controller
                control={control}
                name="amount"
                render={({ field }) => (
                  <CurrencyInput
                    id="amount"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              {errors.amount && (
                <p className="text-destructive text-sm">
                  {errors.amount.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="dueDate">Vencimento</Label>
              <Input id="dueDate" type="date" {...register("dueDate")} />
              {errors.dueDate && (
                <p className="text-destructive text-sm">
                  {errors.dueDate.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-lg border p-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={isRecurring}
                onCheckedChange={(checked) => setIsRecurring(checked === true)}
              />
              Conta recorrente
            </label>
            {isRecurring && (
              <div className="grid gap-3 pl-6 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="periodicity">Periodicidade</Label>
                  <Select
                    value={periodicity}
                    onValueChange={(value) =>
                      setPeriodicity(value as Periodicity)
                    }
                  >
                    <SelectTrigger id="periodicity" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PERIODICITY_LABEL).map(
                        ([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Término</Label>
                  <RadioGroup
                    value={recurrenceEnd}
                    onValueChange={(value) =>
                      setRecurrenceEnd(value as RecurrenceEnd)
                    }
                    className="flex flex-wrap items-center gap-x-4 gap-y-1"
                  >
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="UNLIMITED" />
                      Sem prazo
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <RadioGroupItem value="AFTER_COUNT" />
                      <span className="flex items-center gap-2">
                        Após
                        <Input
                          type="number"
                          min={1}
                          max={120}
                          value={occurrenceCount}
                          disabled={recurrenceEnd !== "AFTER_COUNT"}
                          onChange={(event) =>
                            setOccurrenceCount(event.target.value)
                          }
                          className="h-7 w-16"
                        />
                        ocorrências
                      </span>
                    </label>
                  </RadioGroup>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-lg border p-2">
            <Label>Origem do Pagamento</Label>
            <Controller
              control={control}
              name="paymentOrigin"
              render={({ field }) => (
                <RadioGroup
                  value={field.value}
                  onValueChange={field.onChange}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1"
                >
                  <label className="flex items-center gap-2 text-sm">
                    <RadioGroupItem value="BANCO" />
                    Banco
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <RadioGroupItem value="COFRE" />
                    Cofre (Dinheiro)
                  </label>
                </RadioGroup>
              )}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Observação</Label>
            <Textarea
              id="description"
              rows={1}
              className="min-h-9"
              {...register("description")}
            />
            {errors.description && (
              <p className="text-destructive text-sm">
                {errors.description.message}
              </p>
            )}
          </div>

          <div className="grid gap-3 border-t pt-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="barcode">Código de Barras</Label>
              <Controller
                control={control}
                name="barcode"
                render={({ field }) => (
                  <Input
                    id="barcode"
                    inputMode="numeric"
                    placeholder="00000000000000000000000000000000000000000000"
                    value={field.value ?? ""}
                    onChange={(event) =>
                      field.onChange(event.target.value.replace(/\D/g, ""))
                    }
                  />
                )}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pixKey">Chave PIX</Label>
              <Input id="pixKey" {...register("pixKey")} />
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Controller
                  control={control}
                  name="reminderEnabled"
                  render={({ field }) => (
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(checked) =>
                        field.onChange(checked === true)
                      }
                    />
                  )}
                />
                Lembrete de WhatsApp
              </label>
              {reminderEnabled && (
                <ReminderDateField
                  id="reminderDate"
                  dueDate={dueDateValue}
                  isRecurring={isRecurring}
                  registration={register("reminderDate")}
                  error={errors.reminderDate?.message}
                />
              )}
            </div>
          </div>

          <div className="space-y-1 border-t pt-2">
            <Label>Documentos</Label>
            <FileDropZone files={attachments} onChange={setAttachments} />
          </div>
        </CardContent>
      </Card>

      {serverError && (
        <p className="text-destructive text-sm" role="alert">
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            createAccountsPayable.isPending || uploadAttachment.isPending
          }
          className="from-primary to-brand-secondary bg-gradient-to-b shadow-sm"
        >
          {createAccountsPayable.isPending || uploadAttachment.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Salvando...
            </>
          ) : (
            "Salvar conta"
          )}
        </Button>
      </div>
    </form>
  );
}
