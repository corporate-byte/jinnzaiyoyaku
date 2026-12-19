import { notFound } from "next/navigation";
import { findMenu, getSettings } from "@/lib/settings.ts";

export const dynamic = "force-dynamic";
import BookingWidget from "@/components/BookingWidget";
import { IS_PERSONAL } from "@/lib/supabase.ts";
import { activeStores } from "@/lib/personal.ts";
import { priceText } from "@/lib/bookingMail.ts";
import TeamName, { NoBreakParen } from "@/components/TeamName";

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const config = await getSettings();
  const ev = await findMenu(slug);
  if (!ev) notFound();
  const locationLabel = { google_meet: "Google Meet", zoom: "Zoom", in_person: "対面", phone: "電話" }[ev.location.type];
  return (
    <main className="wrap wide">
      <div className="card booking">
        <aside className="info">
          <p className="muted small"><TeamName name={config.teamName} /></p>
          <h1 style={{ color: ev.color }}><NoBreakParen text={ev.name} /></h1>
          <ul className="meta">
            {IS_PERSONAL ? <li>👤 担当：空いているトレーナー</li> : config.hostName && <li>👤 担当：{config.hostName}</li>}
            <li>🕒 {ev.durationMinutes}分</li>
            {priceText(ev) && <li>💴 料金：{priceText(ev)}</li>}
            <li>📍 {IS_PERSONAL ? "店舗（このあと選べます）" : locationLabel}</li>
            <li>🌏 日本時間 ({config.timeZone})</li>
          </ul>
          <p className="desc">{ev.description}</p>
        </aside>
        <BookingWidget
          slug={ev.slug}
          color={ev.color}
          timeZone={config.timeZone}
          durationMinutes={ev.durationMinutes}
          fields={ev.fields}
          windowDays={ev.bookingWindowDays}
          windowMonths={ev.fields.windowMonths}
          stores={IS_PERSONAL ? activeStores(config).map((st) => ({ id: st.id, name: st.name, address: st.address })) : undefined}
        />
      </div>
    </main>
  );
}
