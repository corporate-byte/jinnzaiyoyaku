import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin.ts";
import { getSettings, saveSettings, validateSettings } from "@/lib/settings.ts";
import { APP_VERSION } from "@/lib/supabase.ts";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "ログインし直してください" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || (body as Record<string, unknown>)._v !== APP_VERSION) {
    return NextResponse.json({ error: "画面が古くなっています（アプリが更新されました）。ページを再読み込みしてから、もう一度変更・保存してください。" }, { status: 409 });
  }
  // 画面を開いたあとにアプリが更新された場合など、知らない項目が送られてこないことがある → 今の値を残す
  if (body && typeof body === "object") {
    const cur = await getSettings();
    const b = body as Record<string, unknown>;
    for (const k of ["bookingMail", "stores", "trainers", "reminderEnabled", "availabilityMode", "availabilityKeyword", "hostName", "hostEmail"] as const) {
      if (!(k in b)) b[k] = cur[k];
    }
    if (Array.isArray(b.eventTypes)) {
      for (const ev of b.eventTypes as Record<string, unknown>[]) {
        const old = cur.eventTypes.find((e) => e.slug === ev.slug);
        if (!old) continue;
        if (!("price" in ev)) ev.price = old.price ?? null;
        if (!("priceLabel" in ev)) ev.priceLabel = old.priceLabel ?? "";
      }
    }
  }
  let s;
  try {
    s = validateSettings(body);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  try {
    await saveSettings(s);
    return NextResponse.json({ ok: true, settings: s });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "保存に失敗しました（データベースに接続できません）" }, { status: 502 });
  }
}
