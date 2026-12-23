import { NextRequest, NextResponse } from "next/server";
import { config } from "@/config/booking.config.ts";
import { findMenu, getSettings, rulesOf } from "@/lib/settings.ts";
import { computeSlots } from "@/lib/slots.ts";
import { addDays } from "@/lib/time.ts";
import { getAvailability, rangeFor } from "@/lib/availability.ts";
import { notifyLine } from "@/lib/line.ts";
import { IS_PERSONAL, SITE_LABEL, RECONNECT_CALENDAR_URL } from "@/lib/supabase.ts";
import { findStore, storeRules, trainerBusy, trainersFor, unionSlots } from "@/lib/personal.ts";

export const dynamic = "force-dynamic";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const s = await getSettings();
  const ev = await findMenu(q.get("slug") ?? "");
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!ev) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!DATE.test(from) || !DATE.test(to) || from > to || addDays(from, 62) < to) {
    return NextResponse.json({ error: "invalid range" }, { status: 400 });
  }
  try {
    const [min, max] = rangeFor(from, to, s.timeZone);
    if (IS_PERSONAL) {
      // パーソナル：店舗の受付時間 × 担当トレーナーの誰かが空いている時間
      const store = findStore(s, q.get("store") ?? "");
      if (!store) return NextResponse.json({ error: "店舗を選んでください" }, { status: 400 });
      const trainers = trainersFor(s, store.id);
      const { busy } = await trainerBusy(trainers, min, max, s.timeZone);
      return NextResponse.json({ timeZone: s.timeZone, slots: unionSlots(ev, storeRules(s, store), trainers, busy, from, to) });
    }
    const av = await getAvailability(s, min, max);
    return NextResponse.json({ timeZone: s.timeZone, slots: computeSlots(ev, rulesOf(s), av.busy, from, to, new Date(), av.windows) });
  } catch (e) {
    console.error(e);
    const g = globalThis as unknown as { __slotAlertAt?: number };
    if (/連携|invalid_grant|token/i.test(String((e as Error).message)) && Date.now() - (g.__slotAlertAt ?? 0) > 6 * 3600e3) {
      g.__slotAlertAt = Date.now();
      await notifyLine(`⚠ ${SITE_LABEL || "面談予約："}予約ページで空き枠を取得できませんでした（Googleカレンダーの連携切れの可能性）。\n↓ここを開いて、予約を入れるアカウントを選んで許可すれば直ります（1分）\n${RECONNECT_CALENDAR_URL}`).catch(() => 0);
    }
    return NextResponse.json({ error: "ただいま予約枠を表示できません。時間をおいて再度お試しください。" }, { status: 502 });
  }
}
