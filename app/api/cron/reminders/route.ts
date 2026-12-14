import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin.ts";
import { safeEqual } from "@/lib/sign.ts";
import { sendTomorrowReminders } from "@/lib/reminders.ts";
import { notifyLine } from "@/lib/line.ts";
import { connectionStatus, mailCheck } from "@/lib/google.ts";
import { SITE_LABEL, RECONNECT_CALENDAR_URL, RECONNECT_MAIL_URL } from "@/lib/supabase.ts";

export const dynamic = "force-dynamic";

// Vercel の定期実行（毎日18時ごろ）か、管理画面のボタンから呼ぶ
async function run(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const byCron = !!process.env.CRON_SECRET && safeEqual(auth, `Bearer ${process.env.CRON_SECRET}`);
  if (!byCron && !(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const appUrl = (process.env.APP_URL?.trim() || req.nextUrl.origin).replace(/\/+$/, "");
  // 毎日の見回り：Googleカレンダーの連携が切れていたらLINEで知らせる（テスト中のアプリは7日で切れるため）
  const st = await connectionStatus().catch((e) => ({ mode: "google" as const, ok: false, detail: String((e as Error).message) }));
  if (st.mode === "google" && !st.ok) {
    await notifyLine(`⚠ ${SITE_LABEL}Googleカレンダーの連携が切れています。予約ページに空き枠が出ません。\n↓ここを開いて、予約を入れるアカウントを選んで許可すれば直ります（1分）\n${RECONNECT_CALENDAR_URL}`).catch(() => 0);
  }
  // Gmail送信（予約時メール・前日リマインド）の連携も見回る
  const mc = await mailCheck().catch(() => "NG");
  if (mc !== "OK") {
    await notifyLine(`⚠ ${SITE_LABEL}メール送信（振込先の案内・前日リマインド）の連携が切れています。\n↓ここを開いて、送信元のGmail（mambalike824）を選んで許可すれば直ります（1分）\n${RECONNECT_MAIL_URL}`).catch(() => 0);
  }
  const r = await sendTomorrowReminders(appUrl);
  if (r.failed) await notifyLine(`⚠ 前日リマインドの送信に失敗：${r.failed}件\n${r.errors.join("\n")}`).catch(() => 0);
  return NextResponse.json(r, { status: r.failed && !r.sent ? 502 : 200 });
}

export const GET = run;
export const POST = run;
