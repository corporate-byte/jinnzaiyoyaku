// 予約が入ったとき、お客様へ送るメール（振込先の案内など）。{名前} などを予約内容に置き換えて送る
import type { Menu, Settings } from "./settings.ts";

/** 料金の表示（例：初回 2,000円） */
export function priceText(ev: Pick<Menu, "price" | "priceLabel">): string {
  if (ev.price == null) return "";
  return `${ev.priceLabel ? `${ev.priceLabel} ` : ""}${ev.price.toLocaleString("ja-JP")}円`;
}

export const MAIL_TAGS = ["{名前}", "{日時}", "{メニュー}", "{店舗}", "{担当}", "{料金}", "{キャンセルURL}", "{チーム名}"] as const;

export function fillBookingMail(
  s: Settings,
  v: { name: string; when: string; menu: string; store?: string; staff?: string; price: string; cancelUrl: string },
): { subject: string; text: string } {
  const map: Record<string, string> = {
    "{名前}": v.name,
    "{日時}": v.when,
    "{メニュー}": v.menu,
    "{店舗}": v.store || "—",
    "{担当}": v.staff || "—",
    "{料金}": v.price || "—",
    "{キャンセルURL}": v.cancelUrl,
    "{チーム名}": s.teamName,
  };
  const fill = (t: string) => t.replace(/\{(名前|日時|メニュー|店舗|担当|料金|キャンセルURL|チーム名)\}/g, (m) => map[m] ?? m);
  return { subject: fill(s.bookingMail.subject), text: fill(s.bookingMail.body) };
}
