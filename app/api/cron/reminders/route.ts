import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin.ts";
import { safeEqual } from "@/lib/sign.ts";
import { sendTomorrowReminders } from "@/lib/reminders.ts";
import { notifyLine } from "@/lib/line.ts";

export const dynamic = "force-dynamic";

// Vercel の定期実行（毎日18時ごろ）か、管理画面のボタンから呼ぶ
async function run(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const byCron = !!process.env.CRON_SECRET && safeEqual(auth, `Bearer ${process.env.CRON_SECRET}`);
  if (!byCron && !(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const appUrl = (process.env.APP_URL?.trim() || req.nextUrl.origin).replace(/\/+$/, "");
  const r = await sendTomorrowReminders(appUrl);
  if (r.failed) await notifyLine(`⚠ 前日リマインドの送信に失敗：${r.failed}件\n${r.errors.join("\n")}`).catch(() => 0);
  return NextResponse.json(r, { status: r.failed && !r.sent ? 502 : 200 });
}

export const GET = run;
export const POST = run;
