"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Paperclip,
  Receipt,
  Repeat,
} from "lucide-react";
import { useAccountsPayable } from "./use-accounts-payable";
import { useCancelAccountsPayable } from "./use-cancel-accounts-payable";
import { PayAccountsPayableDialog } from "./pay-accounts-payable-dialog";
import { AccountsPayableRecurrenceScopeDialog } from "./accounts-payable-recurrence-scope-dialog";
import { DeleteAccountsPayableDialog } from "./delete-accounts-payable-dialog";
import { AccountsPayableRowMenu } from "./accounts-payable-row-menu";
import {
  CATEGORY_COLOR_OVERRIDES,
  STATUS_META,
  getAccountsPayableAttachments,
  getDueDateDisplay,
  getPaymentConfirmationDetail,
  getPaymentConfirmationDisplayName,
} from "./accounts-payable-helpers";
import { useSuppliers } from "@/features/suppliers/presentation/use-suppliers";
import { useCategories } from "@/features/categories/presentation/use-categories";
import {
  formatCurrencyBRL,
  formatDateOnlyBR,
  formatTimeBR,
} from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ApiError } from "@/shared/lib/api-client";
import { EmptyState } from "@/shared/components/empty-state";
import { ConfirmDialog } from "@/shared/components/confirm-dialog";
import { WhatsAppIcon } from "@/shared/components/whatsapp-icon";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/select";
import { Skeleton } from "@/shared/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/table";
import { toast } from "sonner";
import type { AccountsPayableResponseDTO } from "../application/dtos/accounts-payable.response-dto";

export type StatusFilter = "ALL" | "PENDING" | "OVERDUE" | "PAID" | "CANCELLED";

export interface VisibleColumns {
  category: boolean;
  recurring: boolean;
  confirmedBy: boolean;
  attachments: boolean;
}

type SortField =
  | "DUE_DATE"
  | "SUPPLIER"
  | "CATEGORY"
  | "AMOUNT"
  | "STATUS"
  | "RECURRING"
  | "CONFIRMED_BY"
  | "ATTACHMENTS";
type SortDirection = "asc" | "desc";

const DUE_DATE_TONE_CLASS: Record<string, string> = {
  danger: "text-destructive",
  warning: "text-amber-600 dark:text-amber-400",
  default: "text-foreground",
};

function SortableHead({
  label,
  field,
  sort,
  onSort,
  align,
  className,
}: {
  label: string;
  field: SortField;
  sort: { field: SortField; direction: SortDirection } | null;
  onSort: (field: SortField) => void;
  align?: "right";
  className?: string;
}) {
  const active = sort?.field === field;
  return (
    <TableHead
      className={cn(
        "text-foreground hover:text-foreground/80 cursor-pointer font-medium transition-colors select-none",
        align === "right" && "text-right",
        className,
      )}
      onClick={() => onSort(field)}
    >
      <span
        className={cn(
          "inline-flex items-center gap-1",
          align === "right" && "flex-row-reverse",
        )}
      >
        {label}
        {active ? (
          sort.direction === "asc" ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-30" />
        )}
      </span>
    </TableHead>
  );
}

/**
 * Indicador de `reminderStatus` na coluna com ícone de WhatsApp no
 * cabeçalho. Critério: PENDING_SEND (data chegou, ainda não saiu) e
 * FAILED (envio automático falhou, só sai pelo botão) precisam saltar aos olhos — badge âmbar sólido, mesma cor já usada em outros
 * pontos do app pra "precisa de atenção". Os demais são discretos de
 * propósito: SENT é só um check pequeno, NOT_DUE é o ícone apagado,
 * NOT_APPLICABLE nem aparece (── igual às outras colunas "vazias" da
 * tabela, ex: Recorrência).
 *
 * Tooltip mostra só a DATA do último envio (já vem em `lastReminderSentAt`,
 * sem custo extra) — o detalhe completo (automático × manual, por quem)
 * fica reservado pro Drawer, que já paga o custo de buscar o AuditLog
 * pra aba Histórico. Adicionar esse join também na listagem paginada
 * seria uma consulta extra por página só pra alimentar um tooltip.
 */
function ReminderStatusIndicator({
  payable,
}: {
  payable: AccountsPayableResponseDTO;
}) {
  if (payable.reminderStatus === "SENT") {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="text-success inline-flex cursor-help">
            <Check className="h-4 w-4" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          Enviado em{" "}
          {payable.lastReminderSentAt &&
            formatDateOnlyBR(payable.lastReminderSentAt)}
        </TooltipContent>
      </Tooltip>
    );
  }

  if (payable.reminderStatus === "PENDING_SEND") {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex cursor-help rounded-full bg-amber-500 p-1 text-white">
            <WhatsAppIcon className="h-3 w-3" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          Envio marcado para{" "}
          {payable.reminderDate && formatDateOnlyBR(payable.reminderDate)} — sai
          na próxima execução automática
        </TooltipContent>
      </Tooltip>
    );
  }

  if (payable.reminderStatus === "FAILED") {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="bg-destructive inline-flex cursor-help rounded-full p-1 text-white">
            <WhatsAppIcon className="h-3 w-3" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          O envio automático falhou e não será repetido — envie pelo botão de
          WhatsApp da conta
        </TooltipContent>
      </Tooltip>
    );
  }

  if (payable.reminderStatus === "NOT_DUE") {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="text-muted-foreground inline-flex cursor-help opacity-40">
            <WhatsAppIcon className="h-4 w-4" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          Lembrete será enviado em{" "}
          {payable.reminderDate && formatDateOnlyBR(payable.reminderDate)}
        </TooltipContent>
      </Tooltip>
    );
  }

  return <span className="text-muted-foreground text-sm">—</span>;
}

export function AccountsPayableTable({
  canPay,
  canCreate,
  canDelete,
  status,
  categoryId,
  supplierId,
  recurringOnly,
  search,
  dueDateFrom,
  dueDateTo,
  pendingReminderOnly,
  visibleColumns,
  onView,
  onEdit,
  onDuplicate,
  onCreateNew,
}: {
  canPay: boolean;
  canCreate: boolean;
  canDelete: boolean;
  status: StatusFilter;
  categoryId?: string;
  supplierId?: string;
  recurringOnly?: "RECURRING" | "NON_RECURRING";
  search?: string;
  dueDateFrom?: Date;
  dueDateTo?: Date;
  pendingReminderOnly?: boolean;
  visibleColumns: VisibleColumns;
  onView: (
    payable: AccountsPayableResponseDTO,
    tab?: "account" | "history" | "attachments",
  ) => void;
  onEdit: (payable: AccountsPayableResponseDTO) => void;
  onDuplicate: (payable: AccountsPayableResponseDTO) => void;
  onCreateNew: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [payingTarget, setPayingTarget] =
    useState<AccountsPayableResponseDTO | null>(null);
  const [cancelScopeTarget, setCancelScopeTarget] =
    useState<AccountsPayableResponseDTO | null>(null);
  const [cancelPaymentTarget, setCancelPaymentTarget] =
    useState<AccountsPayableResponseDTO | null>(null);
  const [deletingTarget, setDeletingTarget] =
    useState<AccountsPayableResponseDTO | null>(null);
  // `null` = sem ordenação (ordem padrão do backend, dueDate asc) — 3º
  // clique numa coluna limpa a ordenação em vez de alternar pra sempre.
  const [sort, setSort] = useState<{
    field: SortField;
    direction: SortDirection;
  } | null>(null);

  // Reset centralizado: qualquer critério de filtragem (ou o tamanho da
  // página) que mude aqui volta a lista para a página 1 — único ponto
  // de reset, em vez de espalhar `setPage(1)` em cada filtro (foi assim
  // que o bug original nasceu: esqueceram nos KPIs). Datas usam
  // `.getTime()` em vez do objeto `Date`: o range é recriado a cada
  // render do componente pai, então a referência muda mesmo quando o
  // valor não muda — usar o objeto direto disparava o reset à toa.
  const dueDateFromMs = dueDateFrom?.getTime();
  const dueDateToMs = dueDateTo?.getTime();
  const sortField = sort?.field;
  const sortDirection = sort?.direction;
  useEffect(() => {
    setPage(1);
  }, [
    status,
    categoryId,
    supplierId,
    recurringOnly,
    search,
    dueDateFromMs,
    dueDateToMs,
    pendingReminderOnly,
    pageSize,
    sortField,
    sortDirection,
  ]);

  const { data, isLoading } = useAccountsPayable({
    status: status === "ALL" ? undefined : status,
    categoryId,
    supplierId,
    recurringOnly,
    search,
    dueDateFrom,
    dueDateTo,
    pendingReminderOnly,
    page,
    pageSize,
  });
  const { data: suppliers } = useSuppliers();
  const { data: categories } = useCategories();
  const cancelAccountsPayable = useCancelAccountsPayable();

  const supplierById = useMemo(
    () => new Map(suppliers?.map((s) => [s.id, s])),
    [suppliers],
  );
  const categoryById = useMemo(
    () => new Map(categories?.map((c) => [c.id, c])),
    [categories],
  );

  function toggleSort(field: SortField) {
    setSort((prev) => {
      if (!prev || prev.field !== field) return { field, direction: "asc" };
      if (prev.direction === "asc") return { field, direction: "desc" };
      return null;
    });
  }

  const sortedItems = useMemo(() => {
    if (!data) return [];
    if (!sort) return data.items;
    const items = [...data.items];
    const dir = sort.direction === "asc" ? 1 : -1;

    items.sort((a, b) => {
      switch (sort.field) {
        case "AMOUNT":
          return (Number(a.amount) - Number(b.amount)) * dir;
        case "SUPPLIER": {
          const an = supplierById.get(a.supplierId)?.name ?? "";
          const bn = supplierById.get(b.supplierId)?.name ?? "";
          return an.localeCompare(bn) * dir;
        }
        case "CATEGORY": {
          const an = categoryById.get(a.categoryId)?.name ?? "";
          const bn = categoryById.get(b.categoryId)?.name ?? "";
          return an.localeCompare(bn) * dir;
        }
        case "STATUS":
          return (
            STATUS_META[a.displayStatus].label.localeCompare(
              STATUS_META[b.displayStatus].label,
            ) * dir
          );
        case "RECURRING":
          return (
            (Number(a.recurringBillId !== null) -
              Number(b.recurringBillId !== null)) *
            dir
          );
        case "CONFIRMED_BY": {
          const av = getPaymentConfirmationDetail(a)?.userName ?? "";
          const bv = getPaymentConfirmationDetail(b)?.userName ?? "";
          return av.localeCompare(bv) * dir;
        }
        case "ATTACHMENTS":
          return (
            (getAccountsPayableAttachments(a).length +
              a.attachmentsCount -
              (getAccountsPayableAttachments(b).length + b.attachmentsCount)) *
            dir
          );
        case "DUE_DATE":
        default:
          return (
            (new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()) *
            dir
          );
      }
    });
    return items;
    // supplierById/categoryById são recriados a cada render (vindos de query
    // data) — incluir os dados-fonte como dependência evita comparação por
    // referência instável sem perder reatividade.
  }, [data, sort, supplierById, categoryById]);

  async function handleCancel(
    id: string,
    scope: "SINGLE" | "SERIES" = "SINGLE",
  ) {
    try {
      await cancelAccountsPayable.mutateAsync({ accountsPayableId: id, scope });
      toast.success(
        scope === "SERIES" ? "Recorrência encerrada." : "Conta cancelada.",
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Não foi possível cancelar.",
      );
    }
  }

  return (
    <>
      {isLoading && (
        <div className="space-y-2 p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {!isLoading && data && data.items.length === 0 && (
        <EmptyState
          icon={Receipt}
          title="Nenhuma conta encontrada."
          description="As contas a pagar cadastradas aparecem aqui."
          action={
            canCreate && (
              <Button type="button" size="sm" onClick={onCreateNew}>
                Nova Conta
              </Button>
            )
          }
        />
      )}

      {!isLoading && data && data.items.length > 0 && (
        <>
          <div className="max-h-[65vh] overflow-y-auto">
            <Table>
              <TableHeader className="bg-muted/50 sticky top-0 z-10">
                <TableRow className="hover:bg-transparent">
                  <SortableHead
                    label="Vencimento"
                    field="DUE_DATE"
                    sort={sort}
                    onSort={toggleSort}
                    className="pl-4"
                  />
                  <SortableHead
                    label="Beneficiário"
                    field="SUPPLIER"
                    sort={sort}
                    onSort={toggleSort}
                  />
                  {visibleColumns.category && (
                    <SortableHead
                      label="Categoria"
                      field="CATEGORY"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden lg:table-cell"
                    />
                  )}
                  <SortableHead
                    label="Valor"
                    field="AMOUNT"
                    sort={sort}
                    onSort={toggleSort}
                    align="right"
                  />
                  <SortableHead
                    label="Status"
                    field="STATUS"
                    sort={sort}
                    onSort={toggleSort}
                  />
                  {visibleColumns.recurring && (
                    <SortableHead
                      label="Recorrência"
                      field="RECURRING"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden lg:table-cell"
                    />
                  )}
                  {visibleColumns.confirmedBy && (
                    <SortableHead
                      label="Confirmado por"
                      field="CONFIRMED_BY"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden w-[110px] lg:table-cell"
                    />
                  )}
                  {visibleColumns.attachments && (
                    <SortableHead
                      label="Documentos"
                      field="ATTACHMENTS"
                      sort={sort}
                      onSort={toggleSort}
                      className="hidden w-16 lg:table-cell"
                    />
                  )}
                  <TableHead className="hidden w-10 lg:table-cell">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex cursor-help">
                          <WhatsAppIcon className="text-muted-foreground h-4 w-4" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Lembrete de WhatsApp</TooltipContent>
                    </Tooltip>
                  </TableHead>
                  <TableHead className="pr-4 text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedItems.map((payable) => {
                  const badge = STATUS_META[payable.displayStatus];
                  const category = categoryById.get(payable.categoryId);
                  const dueDateDisplay = getDueDateDisplay(
                    payable.dueDate,
                    payable.status,
                  );
                  const paymentConfirmation =
                    getPaymentConfirmationDetail(payable);
                  // "Documentos" combina o boleto legado (link direto,
                  // sem upload) com os anexos reais enviados ao Drive —
                  // `attachmentsCount` vem do `_count` da listagem, não
                  // de uma consulta extra por linha.
                  const legacyAttachments =
                    getAccountsPayableAttachments(payable);
                  const totalAttachments =
                    legacyAttachments.length + payable.attachmentsCount;
                  const canPayThis =
                    canPay &&
                    (payable.displayStatus === "PENDING" ||
                      payable.displayStatus === "OVERDUE");
                  // Cancelar só existe pra: (a) conta PAGA (correção
                  // pontual) ou (b) conta PENDENTE que pertence a uma
                  // recorrência (único jeito de "encerrar recorrência").
                  // Conta pendente avulsa usa Excluir, não Cancelar.
                  const canCancelThis = Boolean(
                    canPay &&
                    ((payable.status === "PENDING" &&
                      payable.recurringBillId) ||
                      payable.status === "PAID"),
                  );

                  return (
                    <TableRow
                      key={payable.id}
                      className="hover:bg-muted/50 cursor-pointer transition-shadow hover:shadow-[inset_3px_0_0_0_var(--primary)]"
                      onClick={() => onView(payable)}
                    >
                      <TableCell className="pl-4">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="cursor-help">
                              <p
                                className={cn(
                                  "font-medium",
                                  DUE_DATE_TONE_CLASS[dueDateDisplay.tone],
                                )}
                              >
                                {dueDateDisplay.top}
                              </p>
                              {dueDateDisplay.bottom && (
                                <p className="text-muted-foreground text-xs">
                                  {dueDateDisplay.bottom}
                                </p>
                              )}
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>
                            {dueDateDisplay.weekday}, {dueDateDisplay.fullDate}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        {supplierById.get(payable.supplierId)?.name ?? "—"}
                      </TableCell>
                      {visibleColumns.category && (
                        <TableCell className="hidden lg:table-cell">
                          {category ? (
                            <Badge
                              variant="outline"
                              className={
                                CATEGORY_COLOR_OVERRIDES[category.name]
                              }
                              style={
                                CATEGORY_COLOR_OVERRIDES[category.name]
                                  ? undefined
                                  : {
                                      borderColor: category.color,
                                      color: category.color,
                                    }
                              }
                            >
                              {category.name}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-right font-medium tabular-nums">
                        {formatCurrencyBRL(payable.amount)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={badge.badgeClassName}
                        >
                          <badge.icon className="h-3 w-3" />
                          {badge.label}
                        </Badge>
                      </TableCell>
                      {visibleColumns.recurring && (
                        <TableCell className="hidden lg:table-cell">
                          {payable.recurringBillId ? (
                            <Badge
                              variant="outline"
                              className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400"
                            >
                              <Repeat className="h-3 w-3" />
                              Recorrente
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              —
                            </span>
                          )}
                        </TableCell>
                      )}
                      {visibleColumns.confirmedBy && (
                        <TableCell className="hidden w-[110px] lg:table-cell">
                          {paymentConfirmation ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <p className="cursor-help truncate text-sm font-medium">
                                  {paymentConfirmation.source === "WhatsApp"
                                    ? getPaymentConfirmationDisplayName(
                                        paymentConfirmation,
                                      )
                                    : paymentConfirmation.userName.split(
                                        " ",
                                      )[0]}
                                </p>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p className="font-medium">
                                  {paymentConfirmation.userName}
                                </p>
                                <p className="text-xs">
                                  Origem: {paymentConfirmation.source}
                                </p>
                                <p className="text-xs">
                                  {formatDateOnlyBR(
                                    paymentConfirmation.confirmedAt,
                                  )}
                                </p>
                                <p className="text-xs">
                                  {formatTimeBR(
                                    paymentConfirmation.confirmedAt,
                                  )}
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              —
                            </span>
                          )}
                        </TableCell>
                      )}
                      {visibleColumns.attachments && (
                        <TableCell
                          className="hidden w-16 lg:table-cell"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {totalAttachments === 0 ? (
                            <span className="text-muted-foreground text-sm">
                              —
                            </span>
                          ) : (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  className="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1 text-sm"
                                  onClick={() => onView(payable, "attachments")}
                                >
                                  <Paperclip className="h-3.5 w-3.5" />
                                  {totalAttachments}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <ul className="space-y-0.5">
                                  {legacyAttachments.map((attachment) => (
                                    <li key={attachment.url}>
                                      {attachment.name}
                                    </li>
                                  ))}
                                  {payable.attachmentsCount > 0 && (
                                    <li>
                                      {payable.attachmentsCount === 1
                                        ? "1 anexo enviado"
                                        : `${payable.attachmentsCount} anexos enviados`}
                                    </li>
                                  )}
                                </ul>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="hidden text-center lg:table-cell">
                        <ReminderStatusIndicator payable={payable} />
                      </TableCell>
                      <TableCell
                        className="pr-4 text-right"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {canPayThis ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-green-700 dark:text-green-400"
                              onClick={() => setPayingTarget(payable)}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Pagar
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onView(payable)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Ver
                            </Button>
                          )}
                          <AccountsPayableRowMenu
                            payable={payable}
                            canCreate={canCreate}
                            canDelete={canDelete}
                            canCancelThis={canCancelThis}
                            onView={() => onView(payable)}
                            onEdit={() => onEdit(payable)}
                            onDuplicate={() => onDuplicate(payable)}
                            onCancelScope={() => setCancelScopeTarget(payable)}
                            onCancelPayment={() =>
                              setCancelPaymentTarget(payable)
                            }
                            onDelete={() => setDeletingTarget(payable)}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              Mostrando {(data.page - 1) * data.pageSize + 1} a{" "}
              {Math.min(data.page * data.pageSize, data.total)} de {data.total}{" "}
              conta(s)
            </span>
            <div className="flex items-center gap-3">
              <PageNav
                page={data.page}
                totalPages={data.totalPages}
                onChange={setPage}
              />
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  // Reset da página acontece no useEffect central acima
                  // (pageSize está nas dependências) — não duplicar aqui.
                  setPageSize(Number(value));
                }}
              >
                <SelectTrigger size="sm" className="w-[130px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 por página</SelectItem>
                  <SelectItem value="20">20 por página</SelectItem>
                  <SelectItem value="50">50 por página</SelectItem>
                  <SelectItem value="100">100 por página</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </>
      )}

      <PayAccountsPayableDialog
        payable={payingTarget}
        open={payingTarget !== null}
        onOpenChange={(open) => !open && setPayingTarget(null)}
      />

      <AccountsPayableRecurrenceScopeDialog
        open={cancelScopeTarget !== null}
        onOpenChange={(open) => !open && setCancelScopeTarget(null)}
        title="Esta conta pertence a uma recorrência"
        description="Como deseja cancelar?"
        singleLabel="Apenas esta conta"
        seriesLabel="Encerrar recorrência"
        confirmLabel="Confirmar"
        isPending={cancelAccountsPayable.isPending}
        onConfirm={async (scope) => {
          if (!cancelScopeTarget) return;
          await handleCancel(cancelScopeTarget.id, scope);
          setCancelScopeTarget(null);
        }}
      />

      <ConfirmDialog
        open={cancelPaymentTarget !== null}
        onOpenChange={(open) => !open && setCancelPaymentTarget(null)}
        title="Cancelar pagamento"
        cancelLabel="Voltar"
        confirmLabel="Cancelar pagamento"
        pendingLabel="Cancelando..."
        isPending={cancelAccountsPayable.isPending}
        onConfirm={async () => {
          if (!cancelPaymentTarget) return;
          await handleCancel(cancelPaymentTarget.id);
          setCancelPaymentTarget(null);
        }}
      />

      <DeleteAccountsPayableDialog
        payable={deletingTarget}
        open={deletingTarget !== null}
        onOpenChange={(open) => !open && setDeletingTarget(null)}
      />
    </>
  );
}

function buildPageList(
  current: number,
  total: number,
): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages: (number | "ellipsis")[] = [1];
  if (current > 3) pages.push("ellipsis");
  for (
    let p = Math.max(2, current - 1);
    p <= Math.min(total - 1, current + 1);
    p++
  ) {
    pages.push(p);
  }
  if (current < total - 2) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

function PageNav({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft className="h-4 w-4" />
        <span className="sr-only">Página anterior</span>
      </Button>
      {buildPageList(page, totalPages).map((entry, index) =>
        entry === "ellipsis" ? (
          <span
            key={`ellipsis-${index}`}
            className="text-muted-foreground px-1.5 text-sm"
          >
            …
          </span>
        ) : (
          <Button
            key={entry}
            type="button"
            variant={entry === page ? "default" : "outline"}
            size="icon"
            className="h-8 w-8"
            onClick={() => onChange(entry)}
          >
            {entry}
          </Button>
        ),
      )}
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight className="h-4 w-4" />
        <span className="sr-only">Próxima página</span>
      </Button>
    </div>
  );
}
