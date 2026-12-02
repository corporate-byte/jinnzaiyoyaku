// 前日リマインド：明日（日本時間）に始まる予約の人に、連携アカウントのGmailからメールを送る
import { listForReminder, markReminded, type ReminderRow } from "./bookingsDb.ts";
import { sendMail } from "./google.ts";
import { getSettings, type Settings } from "./settings.ts";
import { sign } from "./sign.ts";
import { supabaseEnabled } from "./supabase.ts";
import { addDays, formatJa, localDateStr, zonedToUtc } from "./time.ts";

export function reminderText(r: ReminderRow, s: Settings, appUrl: string): { subject: string; text: string } {
  const start = new Date(r.start_at), end = new Date(r.end_at);
  const when = `${formatJa(start, s.timeZone, { month: "long", day: "numeric", weekday: "short" })} ${formatJa(start, s.timeZone, { hour: "2-digit", minute: "2-digit" })}〜${formatJa(end, s.timeZone, { hour: "2-digit", minute: "2-digit" })}`;
  const menu = s.eventTypes.find((e) => e.slug === r.slug);
  const loc = menu?.location;
  const place = r.meet_url
    ? `Google Meet：${r.meet_url}`
    : loc?.type === "zoom" ? `Zoom：${loc.url}` : loc?.type === "in_person" ? `場所：${loc.address}` : loc?.type === "phone" ? "お電話でご連絡します" : "";
  const details = [`■ 日時：${when}`, `■ 内容：${r.menu}`, s.hostName && `■ 担当：${s.hostName}`, place && `■ ${place}`].filter(Boolean).join("\n");
  const text = [
    `${r.name} 様`,
    `${s.teamName}です。明日の面談のご案内です。`,
    details,
    "当日はお時間になりましたら上記からご参加ください。\nご都合が悪くなった場合は、下記からキャンセルできます。\n" + `${appUrl}/cancel/${r.id}?sig=${sign(r.id)}`,
    `お会いできるのを楽しみにしております。\n${s.teamName}`,
  ].join("\n\n");
  return { subject: `【明日】面談のご案内 ${when}`, text };
}

export async function sendTomorrowReminders(appUrl: string): Promise<{ sent: number; failed: number; skipped?: string; errors: string[] }> {
  if (!supabaseEnabled()) return { sent: 0, failed: 0, skipped: "データベース未接続", errors: [] };
  const s = await getSettings();
  if (!s.reminderEnabled) return { sent: 0, failed: 0, skipped: "リマインドはオフです", errors: [] };
  const tomorrow = addDays(localDateStr(new Date(), s.timeZone), 1);
  const rows = await listForReminder(zonedToUtc(tomorrow, "00:00", s.timeZone), zonedToUtc(addDays(tomorrow, 1), "00:00", s.timeZone));
  let sent = 0, failed = 0;
  const errors: string[] = [];
  for (const r of rows) {
    try {
      const m = reminderText(r, s, appUrl);
      await sendMail({ to: r.email, subject: m.subject, text: m.text, replyTo: s.hostEmail || undefined });
      await markReminded(r.id);
      sent++;
    } catch (e) {
      failed++;
      errors.push(String((e as Error).message).slice(0, 200));
    }
  }
  return { sent, failed, errors: [...new Set(errors)] };
}
