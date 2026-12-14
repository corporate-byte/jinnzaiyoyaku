// Supabase（PostgREST）をサーバー側から fetch で呼び出す。キーはサーバーだけが持つ。
export function supabaseEnabled(): boolean {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function sb(path: string, init: RequestInit & { prefer?: string } = {}): Promise<Response> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`; // 旧形式(JWT)の service_role キー
  if (init.prefer) headers.Prefer = init.prefer;
  const res = await fetch(`${process.env.SUPABASE_URL!.replace(/\/$/, "")}/rest/v1${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Supabase ${init.method ?? "GET"} ${path.split("?")[0]} failed: ${res.status} ${await res.text()}`);
  return res;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await sb(`/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** 今動いているアプリの版（Vercelのコミット）。古い画面からの保存を見分けるのに使う */
export const APP_VERSION = process.env.VERCEL_GIT_COMMIT_SHA ?? "dev";

// ---- 同じコードで複数の予約サイトを動かす（面談予約 / パーソナル予約） ----
// DB_PREFIX="personal_" のサイトは personal_bookings などの表を使う。Google連携・LINE通知先の表は共通。
export const DB_PREFIX = (process.env.DB_PREFIX ?? "").trim();
/** このサイトの識別子（予定の印などに使う） */
export const SITE_ID = DB_PREFIX ? DB_PREFIX.replace(/_+$/, "") : "mendan";
/** パーソナル予約（店舗・トレーナーあり）のサイトか */
export const IS_PERSONAL = SITE_ID === "personal";
/** LINE通知の頭に付ける名前 */
export const SITE_LABEL = process.env.SITE_LABEL ?? (IS_PERSONAL ? "【パーソナル】" : "");
/** このサイト用の表名・関数名 */
export const T = (name: "bookings" | "booking_get_settings" | "booking_save_settings") => `${DB_PREFIX}${name}`;

/** Google連携のつなぎ直しをするサイト（面談予約）。LINEのお知らせに載せるリンクに使う */
export const MAIN_SITE_URL = (process.env.MAIN_SITE_URL ?? "https://jinnzaiyoyaku.vercel.app").replace(/\/+$/, "");
export const RECONNECT_CALENDAR_URL = `${MAIN_SITE_URL}/api/auth/google`;
export const RECONNECT_MAIL_URL = `${MAIN_SITE_URL}/api/auth/google?for=mail`;
