import { z } from "zod";
import {
  cuidSchema,
  moneyAmountSchema,
  dateOnlySchema,
  optionalDateOnlySchema,
  shortTextSchema,
} from "@/shared/lib/validators";

const recurrenceInputSchema = z.object({
  periodicity: z.enum(["MONTHLY", "BIWEEKLY", "WEEKLY", "YEARLY"]),
  // undefined = sem prazo (o use case decide o tamanho do lote gerado).
  maxOccurrences: z.number().int().positive().max(120).optional(),
});

export const createAccountsPayableSchema = z.object({
  supplierId: cuidSchema,
  categoryId: cuidSchema,
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  amount: moneyAmountSchema,
  dueDate: dateOnlySchema,
  barcode: shortTextSchema(100),
  digitableLine: shortTextSchema(100),
  pixKey: shortTextSchema(200),
  qrCodeUrl: shortTextSchema(500),
  boletoPdfUrl: shortTextSchema(500),
  paymentOrigin: z.enum(["BANCO", "COFRE"]).default("BANCO"),
  recurringBillId: cuidSchema.optional(),
  /** Presente só quando "Conta recorrente" está marcada no cadastro. */
  recurrence: recurrenceInputSchema.optional(),
  /**
   * Único dia de envio automático do lembrete de WhatsApp (AAAA-MM-DD).
   * Vazio/`null` = sem lembrete automático. Nunca depois do vencimento
   * nem antes de hoje (validado no use case).
   */
  reminderDate: optionalDateOnlySchema,
});

export type CreateAccountsPayableInput = z.infer<
  typeof createAccountsPayableSchema
>;
export type RecurrenceInput = z.infer<typeof recurrenceInputSchema>;
