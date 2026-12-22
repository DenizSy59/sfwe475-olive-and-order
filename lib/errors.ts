// One error shape for Server Actions and API routes (SRS section 8).
export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 500;
export type FieldErrors = Record<string, string[] | undefined>;

export class AppError extends Error {
  constructor(
    public readonly status: ErrorStatus,
    message: string,
    public readonly fieldErrors?: FieldErrors,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type Failure = { ok: false; status: ErrorStatus; message: string; errors?: FieldErrors };

/** Turns anything thrown into a safe message. Database errors are logged, never shown. */
export function toFailure(err: unknown): Failure {
  if (err instanceof AppError) {
    return { ok: false, status: err.status, message: err.message, errors: err.fieldErrors };
  }
  console.error(err);
  // Prisma's codes for the database rules a request can run into
  const code = (err as { code?: unknown } | null)?.code;
  if (code === "P2002") return { ok: false, status: 409, message: "That already exists." };
  if (code === "P2003") return { ok: false, status: 409, message: "A related item is missing." };
  if (code === "P2025") return { ok: false, status: 404, message: "We could not find that item." };
  return { ok: false, status: 500, message: "Something went wrong. Please try again." };
}
