import { NextRequest, NextResponse } from "next/server";
import { config } from "@/config/booking.config.ts";
import { findMenu, getSettings, rulesOf } from "@/lib/settings.ts";
import { recordBooking } from "@/lib/bookingsDb.ts";
import { notifyLine } from "@/lib/line.ts";
import { createEvent, newEventId, sendMail } from "@/lib/google.ts";
import { fillBookingMail, payByText, priceText } from "@/lib/bookingMail.ts";
import { getAvailability, rangeFor } from "@/lib/availability.ts";
import { localDateStr } from "@/lib/time.ts";
import { isSlotAvailable } from "@/lib/slots.ts";
import { sign } from "@/lib/sign.ts";
import { formatJa } from "@/lib/time.ts";
import { IS_PERSONAL, SITE_LABEL, RECONNECT_MAIL_URL } from "@/lib/supabase.ts";
import { chooseTrainer, findStore, storeRules, trainerBusy, trainersFor } from "@/lib/personal.ts";
import type { Store, Trainer } from "@/lib/settings.ts";

export const dynamic = "force-dynamic";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null);
  const s = await getSettings();
  const ev = await findMenu(String(b?.slug ?? ""));
  if (!ev) return NextResponse.json({ error: "メニューが見つかりません" }, { status: 404 });

  const name = String(b.name ?? "").trim().slice(0, 100);
  const email = String(b.email ?? "").trim().slice(0, 200);
  const company = String(b.company ?? "").trim().slice(0, 200);
  const phoneField = ev.fields.phone ?? "required";
  const phone = phoneField === "hidden" ? "" : String(b.phone ?? "").normalize("NFKC").replace(/[‐－ー―]/g, "-").trim().slice(0, 30);
  const message = String(b.message ?? "").trim().slice(0, 2000);
  const start = new Date(String(b.start ?? ""));
  if (!name) return NextResponse.json({ error: "お名前を入力してください" }, { status: 400 });
  if (!EMAIL.test(email)) return NextResponse.json({ error: "メールアドレスが正しくありません" }, { status: 400 });
  if (phoneField === "required" && !phone) return NextResponse.json({ error: "電話番号を入力してください" }, { status: 400 });
  if (phone && (!/^[0-9+()\- ]+$/.test(phone) || phone.replace(/\D/g, "").length < 10 || phone.replace(/\D/g, "").length > 15)) return NextResponse.json({ error: "電話番号が正しくありません（例：090-1234-5678）" }, { status: 400 });
  if (ev.fields.company === "required" && !company) return NextResponse.json({ error: "会社名を入力してください" }, { status: 400 });
  if (ev.fields.message === "required" && !message) return NextResponse.json({ error: "メッセージを入力してください" }, { status: 400 });
  if (isNaN(start.getTime())) return NextResponse.json({ error: "日時が正しくありません" }, { status: 400 });

  const end = new Date(start.getTime() + ev.durationMinutes * 60000);
  try {
    const day = localDateStr(start, s.timeZone);
    const [min, max] = rangeFor(day, day, s.timeZone);
    let store: Store | undefined;
    let trainer: Trainer | null = null;
    if (IS_PERSONAL) {
      // パーソナル：選ばれた店舗で、その時間に空いているトレーナーを自動で割り当て
      store = findStore(s, String(b.store ?? ""));
      if (!store) return NextResponse.json({ error: "店舗を選んでください" }, { status: 400 });
      const trainers = trainersFor(s, store.id);
      const { busy, booked } = await trainerBusy(trainers, min, max, s.timeZone);
      trainer = chooseTrainer(ev, storeRules(s, store), trainers, busy, booked, start.toISOString());
      if (!trainer) return NextResponse.json({ error: "この時間はすでに埋まっています。別の時間を選んでください。" }, { status: 409 });
    } else {
      const av = await getAvailability(s, min, max);
      if (!isSlotAvailable(ev, rulesOf(s), av.busy, start.toISOString(), new Date(), av.windows)) {
        return NextResponse.json({ error: "この時間はすでに埋まっています。別の時間を選んでください。" }, { status: 409 });
      }
    }

    const appUrl = (process.env.APP_URL?.trim() || req.nextUrl.origin).replace(/\/+$/, "");
    const locationText = store
      ? [store.name, store.address].filter(Boolean).join(" ")
      : ev.location.type === "zoom" ? ev.location.url : ev.location.type === "in_person" ? ev.location.address : undefined;
    const staffName = trainer ? trainer.name : s.hostName;
    const eventId = newEventId();
    const cancelUrl = `${appUrl}/cancel/${eventId}?sig=${sign(eventId)}`;
    const lines = [
      `予約メニュー: ${ev.name}`,
      ev.location.type === "zoom" && ev.location.url && `Zoom: ${ev.location.url}`,
      store && `店舗: ${store.name}`,
      staffName && `担当: ${staffName}`,
      `お名前: ${name}`,
      `メール: ${email}`,
      phone && `電話: ${phone}`,
      company && `会社名: ${company}`,
      message && `\nメッセージ:\n${message}`,
      `\nキャンセルはこちら: ${cancelUrl}`,
    ].filter(Boolean);

    // 予約時メール（振込先の案内など）の文面。Googleカレンダーの招待メールにも同じ内容が載るよう、予定の説明にも入れる
    const whenLong = `${formatJa(start, s.timeZone, { year: "numeric", month: "long", day: "numeric", weekday: "short" })} ${formatJa(start, s.timeZone, { hour: "2-digit", minute: "2-digit" })}〜${formatJa(end, s.timeZone, { hour: "2-digit", minute: "2-digit" })}`;
    const bookingMail = s.bookingMail.enabled
      ? fillBookingMail(s, { name, when: whenLong, menu: ev.name, store: store ? [store.name, store.address].filter(Boolean).join(" ") : "", staff: staffName, price: priceText(ev), payBy: payByText(start, s.timeZone), cancelUrl })
      : null;
    const description = bookingMail ? `${bookingMail.text}\n\n――――――――――\n${lines.join("\n")}` : lines.join("\n");

    const created = await createEvent({
      id: eventId,
      calendarId: config.bookingCalendar,
      summary: store ? `${ev.name} - ${name}様（${store.name}・${trainer?.name}）` : `${ev.name} - ${name}様`,
      description,
      start,
      end,
      timeZone: s.timeZone,
      attendee: { email, name },
      extraAttendees: trainer
        ? trainer.email && trainer.email.toLowerCase() !== email.toLowerCase() ? [{ email: trainer.email, name: trainer.name }] : []
        : s.hostEmail && s.hostEmail.toLowerCase() !== email.toLowerCase() ? [{ email: s.hostEmail, name: s.hostName || "担当者" }] : [],
      googleMeet: !store && ev.location.type === "google_meet", // 店舗での予約（パーソナル）はMeetを作らない
      location: locationText,
      // 拡張プロパティは1値1024バイトまで
      meta: { slug: ev.slug, menu: ev.name, name, email, phone, company, message: message.slice(0, 300), ...(store ? { store: store.name } : {}), ...(trainer ? { trainer: trainer.name } : {}) },
    });

    // 予約記録を Supabase に保存（失敗しても予約自体は成立しているので続行）
    await recordBooking({
      id: created.id, slug: ev.slug, menu: ev.name, start, end, name, email, phone, company, message, meetUrl: created.meetUrl,
      storeId: store?.id, storeName: store?.name, trainerId: trainer?.id, trainerName: trainer?.name,
    }).catch((e) => console.error("recordBooking failed", e));

    // 社内へLINE通知（失敗しても予約は成立）
    const when = `${formatJa(start, s.timeZone, { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" })}〜${formatJa(end, s.timeZone, { hour: "2-digit", minute: "2-digit" })}`;
    await notifyLine(
      [`🔔 ${SITE_LABEL}新しい${IS_PERSONAL ? "" : "面談"}予約`, `${name} 様${company ? `（${company}）` : ""}`, when, ev.name, store && `店舗: ${store.name}`, trainer && `担当トレーナー: ${trainer.name}`, `メール: ${email}`, phone && `電話: ${phone}`, message && `メッセージ: ${message.slice(0, 300)}`, created.meetUrl && `Meet: ${created.meetUrl}`, ev.location.type === "zoom" && ev.location.url && `Zoom: ${ev.location.url}`, `管理画面: ${appUrl}/admin`]
        .filter(Boolean)
        .join("\n"),
    ).catch((e) => console.error("notifyLine failed", e));

    // お客様へ予約時のメール（振込先の案内など）。失敗しても予約は成立、社内にLINEで知らせる
    let mailSent = false;
    if (bookingMail) {
      const m = bookingMail;
      try {
        await sendMail({ to: email, subject: m.subject, text: m.text, replyTo: trainer?.email || s.hostEmail || undefined });
        mailSent = true;
      } catch (e) {
        console.error("booking mail failed", e);
        await notifyLine(`⚠ ${SITE_LABEL}予約時のメール（振込先の案内）を送れませんでした\n${name} 様 ${when}（${email}）\n${String((e as Error).message).slice(0, 150)}${/連携|invalid_grant|許可がありません/.test(String((e as Error).message)) ? `\n↓ここを開いて送信元のGmailを選んで許可すれば直ります\n${RECONNECT_MAIL_URL}\n（このお客様には手動で振込先をご連絡ください）` : ""}`).catch(() => 0);
      }
    }

    return NextResponse.json({
      ok: true,
      mailSent,
      price: priceText(ev) || null,
      eventId: created.id,
      start: start.toISOString(),
      end: end.toISOString(),
      label: formatJa(start, s.timeZone, { year: "numeric", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" }),
      meetUrl: created.meetUrl ?? null,
      locationText: locationText ?? null,
      storeName: store?.name ?? null,
      staffName: staffName || null,
      cancelUrl,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "予約の作成に失敗しました。時間をおいて再度お試しください。" }, { status: 502 });
  }
}
