// 予約の記録（Supabase の bookings テーブル）。Supabase 未設定なら何もしない。
import { sb, supabaseEnabled, T } from "./supabase.ts";
import type { Booking } from "./google.ts";

type Row = {
  id: string; slug: string; menu: string; start_at: string; end_at: string; name: string; email: string;
  phone?: string | null; company: string | null; message: string | null; meet_url: string | null; status: string;
  store_id?: string | null; store_name?: string | null; trainer_id?: string | null; trainer_name?: string | null;
};

export async function recordBooking(b: Omit<Booking, "htmlLink">): Promise<void> {
  if (!supabaseEnabled()) return;
  await sb(`/${T("bookings")}`, {
    method: "POST",
    prefer: "return=minimal",
    body: JSON.stringify({
      id: b.id, slug: b.slug, menu: b.menu, start_at: b.start.toISOString(), end_at: b.end.toISOString(),
      name: b.name, email: b.email, phone: b.phone || null, company: b.company || null, message: b.message || null, meet_url: b.meetUrl ?? null, status: "confirmed",
      store_id: b.storeId ?? null, store_name: b.storeName ?? null, trainer_id: b.trainerId ?? null, trainer_name: b.trainerName ?? null,
    }),
  });
}

export async function markCancelled(id: string, by: "guest" | "admin"): Promise<void> {
  if (!supabaseEnabled()) return;
  await sb(`/${T("bookings")}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: JSON.stringify({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: by }),
  });
}

export async function listBookingsDb(from: Date, to: Date): Promise<Booking[]> {
  const q = new URLSearchParams({ select: "*", status: "eq.confirmed", order: "start_at.asc" });
  q.append("start_at", `gte.${from.toISOString()}`);
  q.append("start_at", `lt.${to.toISOString()}`);
  const rows = (await (await sb(`/${T("bookings")}?${q}`)).json()) as Row[];
  return rows.map((r) => ({
    id: r.id, slug: r.slug, menu: r.menu, start: new Date(r.start_at), end: new Date(r.end_at), name: r.name, email: r.email,
    phone: r.phone ?? "", company: r.company ?? "", message: r.message ?? "", meetUrl: r.meet_url ?? undefined,
    storeId: r.store_id ?? undefined, storeName: r.store_name ?? undefined, trainerId: r.trainer_id ?? undefined, trainerName: r.trainer_name ?? undefined,
  }));
}

/** トレーナーごとの確定済み予約の時間（二重予約防止・割り当ての偏り防止用） */
export async function trainerBookings(trainerIds: string[], from: Date, to: Date): Promise<{ trainerId: string; start: Date; end: Date }[]> {
  if (!supabaseEnabled() || !trainerIds.length) return [];
  const q = new URLSearchParams({ select: "trainer_id,start_at,end_at", status: "eq.confirmed", trainer_id: `in.(${trainerIds.map((t) => `"${t}"`).join(",")})` });
  q.append("start_at", `lt.${to.toISOString()}`);
  q.append("end_at", `gt.${from.toISOString()}`);
  const rows = (await (await sb(`/${T("bookings")}?${q}`)).json()) as { trainer_id: string; start_at: string; end_at: string }[];
  return rows.map((r) => ({ trainerId: r.trainer_id, start: new Date(r.start_at), end: new Date(r.end_at) }));
}

export type ReminderRow = Row & { reminder_sent_at: string | null };

/** 期間内に始まる、まだリマインドを送っていない確定済みの予約 */
export async function listForReminder(from: Date, to: Date): Promise<ReminderRow[]> {
  const q = new URLSearchParams({ select: "*", status: "eq.confirmed", reminder_sent_at: "is.null", order: "start_at.asc" });
  q.append("start_at", `gte.${from.toISOString()}`);
  q.append("start_at", `lt.${to.toISOString()}`);
  return (await (await sb(`/${T("bookings")}?${q}`)).json()) as ReminderRow[];
}

export async function markReminded(id: string): Promise<void> {
  await sb(`/${T("bookings")}?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ reminder_sent_at: new Date().toISOString() }) });
}

/** 1件の予約記録（キャンセルページの表示用）。なければ null */
export async function getBookingRow(id: string): Promise<{ summary: string; start: Date; end: Date; status: string } | null> {
  if (!supabaseEnabled()) return null;
  const q = new URLSearchParams({ select: "menu,name,start_at,end_at,status,store_name", id: `eq.${id}` });
  const rows = (await (await sb(`/${T("bookings")}?${q}`)).json()) as { menu: string; name: string; start_at: string; end_at: string; status: string; store_name: string | null }[];
  const r = rows[0];
  if (!r) return null;
  return { summary: `${r.menu}${r.store_name ? `（${r.store_name}）` : ""} - ${r.name}様`, start: new Date(r.start_at), end: new Date(r.end_at), status: r.status };
}
