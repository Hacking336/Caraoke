export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
}

export function handleError(err: unknown): Response {
  if (err instanceof ApiError) return json({ error: err.message }, err.status);
  const message = err instanceof Error ? err.message : "Unexpected error";
  if (/UNIQUE constraint failed|duplicate key value violates unique constraint/i.test(message)) {
    return json({ error: "That record already exists." }, 409);
  }
  if (/FOREIGN KEY constraint failed|violates foreign key constraint/i.test(message)) {
    return json({ error: "This record is still used by other data, so it cannot be removed." }, 409);
  }
  if (/CHECK constraint failed|violates check constraint/i.test(message)) {
    return json({ error: "The value is not allowed." }, 400);
  }
  console.error("[api] error:", err);
  return json({ error: "Something went wrong. Please try again." }, 500);
}

export function str(value: unknown, max = 500): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function requireFields(obj: Record<string, unknown>, fields: string[]): void {
  for (const f of fields) {
    const v = obj[f];
    if (v === undefined || v === null || v === "" || (typeof v === "string" && !v.trim())) {
      throw new ApiError(400, `Missing required field: ${f}`);
    }
  }
}
