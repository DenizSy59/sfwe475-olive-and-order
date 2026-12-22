// Zod checks for everything that comes from outside (forms, URLs, API bodies).
import { z } from "zod";
import { AppError } from "./errors";
import { CARRIERS, INSPECTIONS, OUTCOMES, REASON_CATEGORIES, STATUSES } from "./domain/types";

// PostgreSQL cannot store a zero byte, and half of a surrogate pair is not valid UTF-8.
const storable = (value: string) => !value.includes("\u0000") && !/\p{Cs}/u.test(value);
const UNSTORABLE = "Remove the unusual characters.";

export const IdSchema = z.coerce.number().int().positive().max(2_147_483_647);
// an unusable search is ignored, like an unknown status filter
export const SearchSchema = z.string().trim().max(50).refine(storable).catch("");
export const PageSchema = z.coerce.number().int().min(1).max(100_000).catch(1);

export const LookupSchema = z.object({
  orderId: z.coerce.number({ error: "Enter your order number." }).int("Enter your order number.").positive("Enter your order number.").max(2_147_483_647, "Enter your order number."),
  lookupCode: z.string({ error: "Enter your lookup code." }).trim().min(1, "Enter your lookup code.").max(50).refine(storable, UNSTORABLE),
});

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password.").max(200),
});

export const CreateReturnSchema = z
  .object({
    orderId: IdSchema,
    outcome: z.enum(OUTCOMES),
    reasonCategory: z.enum(REASON_CATEGORIES, { error: "Choose a reason." }),
    reason: z.string().trim().min(5, "Write at least 5 characters.").max(500).refine(storable, UNSTORABLE),
    special: z.boolean().default(false),
    explanation: z.string().trim().max(1000).refine(storable, UNSTORABLE).optional(),
    lines: z
      .array(
        z.object({
          orderLineId: IdSchema,
          quantity: z.number().int("Use whole numbers.").min(0, "Quantity cannot be negative."),
        }),
      )
      .max(100, "Too many items.")
      .transform((lines) => lines.filter((l) => l.quantity > 0))
      .pipe(z.array(z.object({ orderLineId: z.number(), quantity: z.number() })).min(1, "Choose at least one item.")),
  })
  .superRefine((value, ctx) => {
    if (value.special && (value.explanation ?? "").length < 10) {
      ctx.addIssue({ code: "custom", path: ["explanation"], message: "Explain what happened (at least 10 characters)." });
    }
  });
export const ChangeStatusSchema = z.object({
  to: z.enum(STATUSES),
  reason: z.string().trim().max(1000).refine(storable, UNSTORABLE).optional(),
  // how many history steps the staff member's page showed
  seen: z.coerce.number().int().min(0).optional(),
});

export const ShipmentSchema = z.object({
  carrier: z.enum(CARRIERS, { error: "Choose how you sent it." }),
  trackingNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{5,40}$/, "Use 5 to 40 letters, numbers, spaces or dashes."),
});

export const InspectionSchema = z.object({
  results: z
    .array(z.object({ returnLineId: IdSchema, result: z.enum(INSPECTIONS, { error: "Choose a result for every item." }) }))
    .min(1),
});

export const NoteSchema = z.object({
  text: z.string().trim().min(1, "Write a note first.").max(1000).refine(storable, UNSTORABLE),
});

export const WindowSchema = z.object({
  // an empty box must not silently become 0
  days: z
    .string()
    .trim()
    .min(1, "Enter a number of days.")
    .transform(Number)
    .pipe(z.number({ error: "Enter a number of days." }).int("Use whole days.").min(0, "Cannot be negative.").max(365, "At most 365 days.")),
});

/** safeParse that reports failures in the shared error shape (400). */
export function parseInput<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "form");
      (fieldErrors[field] ??= []).push(issue.message);
    }
    throw new AppError(400, "Please check the form.", fieldErrors);
  }
  return parsed.data;
}
