import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin.ts";
import { lineEnabled, notifyLine } from "@/lib/line.ts";
import { IS_PERSONAL, SITE_LABEL } from "@/lib/supabase.ts";

export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "ログインし直してください" }, { status: 401 });
  if (!lineEnabled()) return NextResponse.json({ error: "LINEの設定（LINE_CHANNEL_ACCESS_TOKEN / LINE_CHANNEL_SECRET）がまだです" }, { status: 400 });
  const n = await notifyLine(`🔔 ${SITE_LABEL}テスト通知\n${IS_PERSONAL ? "パーソナル" : "面談"}予約アプリからのテストです。予約・キャンセルがあるとここにお知らせします。`);
  return n ? NextResponse.json({ ok: true, sent: n }) : NextResponse.json({ error: `送り先がありません。公式アカウントをLINEグループに招待し、グループで「${IS_PERSONAL ? "パーソナル登録" : "面談登録"}」と送ってください` }, { status: 400 });
}
