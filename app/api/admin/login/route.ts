import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, checkPassword, sessionValue } from "@/lib/admin.ts";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  // ログイン後に戻る先：このサイトの中のパスだけ（例：/api/auth/google?for=mail）
  const next = String(form.get("next") ?? "");
  const safeNext = /^\/(admin|api\/auth\/google)(\/|\?|$)/.test(next) ? next : "/admin";
  const url = new URL(safeNext, req.url);
  if (!checkPassword(String(form.get("password") ?? ""))) {
    await new Promise((r) => setTimeout(r, 800)); // 総当たり対策
    return NextResponse.redirect(new URL(`/admin/login?error=1${safeNext !== "/admin" ? `&next=${encodeURIComponent(safeNext)}` : ""}`, req.url), 303);
  }
  const { value, maxAge } = sessionValue();
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(ADMIN_COOKIE, value, { httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", path: "/", maxAge });
  return res;
}
