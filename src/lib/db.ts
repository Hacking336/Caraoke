// Supabase data layer. Server-side only.
// All SQL runs through the `caraoke_exec` Postgres function in the Supabase
// project using the service role key. The function returns rows and row counts
// as JSON so the existing SQL queries keep working.

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

type Row = Record<string, unknown>;
type ExecResult = { rows: Row[]; changes: number };

function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Invalid numeric SQL parameter.");
    return String(value);
  }
  if (value instanceof Date) return `'${value.toISOString()}'`;
  if (value instanceof Uint8Array) return `'\\x${Buffer.from(value).toString("hex")}'::bytea`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Replace `?` placeholders with escaped SQL literals (skips text inside single quotes). */
function interpolate(sql: string, params: unknown[]): string {
  let out = "";
  let index = 0;
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inString && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inString = !inString;
      }
      continue;
    }
    if (ch === "?" && !inString) {
      if (index >= params.length) throw new Error("Missing SQL parameter.");
      out += sqlLiteral(params[index++]);
      continue;
    }
    out += ch;
  }
  if (index !== params.length) throw new Error("Too many SQL parameters.");
  return out;
}

async function rpc(mode: "select" | "returning" | "exec", query: string): Promise<ExecResult> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/caraoke_exec`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({ query, mode }),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || `Supabase request failed (${res.status}).`);
  const data = JSON.parse(text) as ExecResult;
  return { rows: Array.isArray(data.rows) ? data.rows : [], changes: Number(data.changes) || 0 };
}

export async function all<T = Row>(sql: string, ...params: unknown[]): Promise<T[]> {
  const res = await rpc("select", interpolate(sql, params));
  return res.rows as T[];
}

export async function get<T = Row>(sql: string, ...params: unknown[]): Promise<T | undefined> {
  const rows = await all<T>(sql, ...params);
  return rows[0];
}

export async function run(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
  const res = await rpc("exec", interpolate(sql, params));
  return { changes: res.changes };
}

/** Insert a row and return its new id (adds RETURNING id when missing). */
export async function insertReturningId(sql: string, ...params: unknown[]): Promise<number> {
  let query = sql.trim().replace(/;\s*$/, "");
  if (!/\breturning\b/i.test(query)) query += " RETURNING id";
  const res = await rpc("returning", interpolate(query, params));
  return res.rows.length ? Number((res.rows[0] as { id?: number }).id ?? 0) : 0;
}

export const SONG_COLUMNS =
  "s.id, s.title, s.artist, s.album, s.genre, s.language, s.duration_seconds, s.artwork_url, (s.artwork_blob IS NOT NULL)::int AS has_artwork, s.audio_url, s.guide_audio_url, s.audio_status, s.audio_source, s.lyrics_source, s.is_demo, s.is_active, s.created_at";
