import { config } from "@/config/booking.config.ts";
import { getEvent } from "@/lib/google.ts";
import { getBookingRow } from "@/lib/bookingsDb.ts";
import { verify } from "@/lib/sign.ts";
import { getSettings } from "@/lib/settings.ts";
import { formatJa } from "@/lib/time.ts";
import CancelButton from "@/components/CancelButton";

export const dynamic = "force-dynamic";

export default async function CancelPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ sig?: string }>;
}) {
  const { eventId } = await params;
  const { sig = "" } = await searchParams;
  const valid = verify(eventId, sig);
  const tz = (await getSettings()).timeZone;
  // まず予約の記録（Supabase）から。なければGoogleカレンダーから。読めなくても画面は落とさない
  let ev: { summary: string; start: Date; end: Date; status: string } | null = null;
  let loadError = false;
  if (valid) {
    try {
      ev = await getBookingRow(eventId);
      if (!ev) ev = await getEvent(config.bookingCalendar, eventId);
    } catch (e) {
      console.error("cancel page load failed", e);
      loadError = true;
    }
  }
  return (
    <main className="wrap">
      <div className="card pad center">
        {!valid ? (
          <p>このリンクは無効です。</p>
        ) : loadError ? (
          <>
            <h1>予約のキャンセル</h1>
            <p className="muted">予約の内容を読み込めませんでしたが、下のボタンからキャンセルできます。</p>
            <CancelButton eventId={eventId} sig={sig} />
          </>
        ) : !ev || ev.status === "cancelled" ? (
          <p>この予約は見つからないか、すでにキャンセルされています。</p>
        ) : (
          <>
            <h1>予約のキャンセル</h1>
            <p className="big">{ev.summary}</p>
            <p>
              {formatJa(ev.start, tz, { year: "numeric", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" })}
              {" 〜 "}
              {formatJa(ev.end, tz, { hour: "2-digit", minute: "2-digit" })}
            </p>
            <CancelButton eventId={eventId} sig={sig} />
          </>
        )}
      </div>
    </main>
  );
}
