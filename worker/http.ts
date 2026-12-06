// Small helpers shared by every Tab & Tally API.

export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford Base32

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
  });

export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();

/** Uniform random integer in [0, n) using rejection sampling (no modulo bias). */
export function randomInt(n: number): number {
  if (n <= 0 || n > 2 ** 32) throw new RangeError("n out of range");
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

export function newReference(prefix: string): string {
  const s = Array.from({ length: 8 }, () => ALPHABET[randomInt(32)]).join("");
  return `${prefix}-${s.slice(0, 4)}-${s.slice(4)}`;
}

export const refPattern = (prefix: string) => new RegExp(`^${prefix}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$`);

/** A long random secret for private links (160 bits). */
export function newToken(): string {
  return Array.from({ length: 32 }, () => ALPHABET[randomInt(32)]).join("").toLowerCase();
}

/** Secrets are stored hashed, so a database leak can't be used to open anyone's link. */
export async function hashToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token.toLowerCase()));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function cleanText(v: unknown, field: string, max: number): string {
  if (typeof v !== "string") throw new HttpError(400, `${field} is required`);
  const s = v.trim().replace(/\s+/g, " ");
  if (!s) throw new HttpError(400, `${field} is required`);
  if (s.length > max) throw new HttpError(400, `${field} is too long (max ${max})`);
  return s;
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (b && typeof b === "object") return b as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, "Invalid JSON body");
}

/**
 * Multi-row INSERTs, split so no statement binds more than 100 values (D1's limit). Fewer statements than one INSERT per row. `tail` is added to each (e.g. ON CONFLICT ...).
 */
export function inserts(db: D1Database, head: string, cols: number, rows: unknown[][], tail = ""): D1PreparedStatement[] {
  const per = Math.max(1, Math.floor(100 / cols));
  const one = `(${Array.from({ length: cols }, () => "?").join(", ")})`;
  const out: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += per) {
    const part = rows.slice(i, i + per);
    out.push(db.prepare(`${head} VALUES ${part.map(() => one).join(", ")}${tail ? " " + tail : ""}`).bind(...part.flat()));
  }
  return out;
}

/** Splits ids so an `IN (...)` list stays under D1's 100 bound values per statement. */
export function chunks<T>(xs: T[], size = 90): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
