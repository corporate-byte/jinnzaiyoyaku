// 予約が入ったとき、お客様へ送るメール（振込先の案内など）。{名前} などを予約内容に置き換えて送る
import type { Menu, Settings } from "./settings.ts";

/** 料金の表示（例：初回 2,000円） */
export function priceText(ev: Pick<Menu, "price" | "priceLabel">): string {
  if (ev.price == null) return "";
  return `${ev.priceLabel ? `${ev.priceLabel} ` : ""}${ev.price.toLocaleString("ja-JP")}円`;
}

export const MAIL_TAGS = ["{名前}", "{日時}", "{メニュー}", "{店舗}", "{担当}", "{料金}", "{支払期限}", "{キャンセルURL}", "{チーム名}"] as const;

export function fillBookingMail(
  s: Settings,
  v: { name: string; when: string; menu: string; store?: string; staff?: string; price: string; payBy?: string; cancelUrl: string },
): { subject: string; text: string } {
  const map: Record<string, string> = {
    "{名前}": v.name,
    "{日時}": v.when,
    "{メニュー}": v.menu,
    "{店舗}": v.store || "—",
    "{担当}": v.staff || "—",
    "{料金}": v.price || "—",
    "{支払期限}": v.payBy || "—",
    "{キャンセルURL}": v.cancelUrl,
    "{チーム名}": s.teamName,
  };
  const fill = (t: string) => t.replace(/\{(名前|日時|メニュー|店舗|担当|料金|支払期限|キャンセルURL|チーム名)\}/g, (m) => map[m] ?? m);
  return { subject: fill(s.bookingMail.subject), text: fill(s.bookingMail.body) };
}

/** 支払期限：予約日の前日 23:59（例：12月19日(土) 23:59） */
export function payByText(start: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(start);
  const [y, m, d] = day.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1, 12)); // 前日の正午（UTC）→ 日付の表示用
  const label = new Intl.DateTimeFormat("ja-JP", { timeZone: "UTC", month: "long", day: "numeric", weekday: "short" }).format(prev);
  return `${label} 23:59`;
}
