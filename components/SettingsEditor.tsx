"use client";
import { useState } from "react";
import type { Settings, Menu, Hours, Store, Trainer } from "@/lib/settings";

const DAYS = [1, 2, 3, 4, 5, 6, 0] as const;
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const COLORS = ["#1F74F2", "#0E9F6E", "#E8590C", "#D6336C", "#7048E8", "#495057"];

const newMenu = (n: number): Menu => ({
  slug: `menu-${n}`,
  name: "新しいメニュー（30分）",
  description: "",
  durationMinutes: 30,
  intervalMinutes: 30,
  bufferBeforeMinutes: 0,
  bufferAfterMinutes: 0,
  minNoticeMinutes: 120,
  bookingWindowDays: 30,
  location: { type: "google_meet" },
  color: COLORS[n % COLORS.length],
  fields: { company: "optional", message: "optional" },
  active: true,
});

/** 曜日ごとの受付時間の編集（全体・店舗ごとで共通） */
function HoursEditor({ hours, edit }: { hours: Hours; edit: (f: (h: Hours) => void) => void }) {
  return (
    <div className="hours-edit">
      {DAYS.map((w) => {
        const list = hours[w] ?? [];
        return (
          <div key={w} className="hour-row">
            <span className={`wd-l ${w === 0 ? "sun" : w === 6 ? "sat" : ""}`}>{WEEK[w]}</span>
            <div className="ranges">
              {list.length === 0 && <span className="muted">休み</span>}
              {list.map((r, i) => (
                <span key={i} className="range">
                  <input type="time" step={900} value={r.start} onChange={(e) => edit((h) => void (h[w][i].start = e.target.value))} />
                  〜
                  <input type="time" step={900} value={r.end} onChange={(e) => edit((h) => void (h[w][i].end = e.target.value))} />
                  <button className="x" aria-label="削除" onClick={() => edit((h) => void h[w].splice(i, 1))}>×</button>
                </span>
              ))}
              <button
                className="link small"
                onClick={() =>
                  edit((h) => {
                    h[w] ??= [];
                    const last = h[w].at(-1);
                    h[w].push(last ? { start: last.end < "18:00" ? last.end : "18:00", end: "19:00" } : { start: "10:00", end: "19:00" });
                  })
                }
              >
                ＋時間帯
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// 店舗・トレーナーのIDは自動（他と重ならない番号）
const uid = (prefix: string, n: number) => `${prefix}-${n}-${Math.random().toString(36).slice(2, 6)}`;
const newStore = (n: number, hours: Hours): Store => ({ id: uid("store", n), name: `店舗${n}`, address: "", weeklyHours: structuredClone(hours), active: true });
const newTrainer = (n: number): Trainer => ({ id: uid("t", n), name: `トレーナー${n}`, email: "", storeIds: [], active: true });

export default function SettingsEditor({ initial, personal = false, version = "" }: { initial: Settings; personal?: boolean; version?: string }) {
  const [s, setS] = useState<Settings>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newDate, setNewDate] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  const up = (f: (d: Settings) => void) =>
    setS((cur) => {
      const d = structuredClone(cur);
      f(d);
      return d;
    });
  const upMenu = (i: number, f: (m: Menu) => void) => up((d) => f(d.eventTypes[i]));

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, _v: version }) });
      const j = await r.json();
      if (!r.ok) setMsg({ ok: false, text: j.error || "保存に失敗しました" });
      else {
        setS(j.settings);
        setMsg({ ok: true, text: "保存しました。予約ページにすぐ反映されます。" });
      }
    } catch {
      setMsg({ ok: false, text: "通信エラーが発生しました" });
    } finally {
      setSaving(false);
    }
  }

  // 「締切」は 時間 or 分 で入力
  const noticeHours = (m: Menu) => m.minNoticeMinutes / 60;

  return (
    <div className="settings">
      <section className="card pad">
        <h2>基本</h2>
        <label className="field">
          チーム名（予約ページの上に表示。全角スペース「　」を入れるとそこで改行します）
          <input value={s.teamName} onChange={(e) => up((d) => void (d.teamName = e.target.value))} />
        </label>
        {!personal && (
          <div className="menu-form" style={{ padding: "12px 0 0" }}>
          <label className="field">
            担当者名（予約ページに表示）
            <input value={s.hostName} placeholder="例：松本" onChange={(e) => up((d) => void (d.hostName = e.target.value))} />
          </label>
          <label className="field">
            担当者のメールアドレス
            <input type="email" value={s.hostEmail} placeholder="例：matsumoto@example.com" onChange={(e) => up((d) => void (d.hostEmail = e.target.value))} />
          </label>
        </div>
        )}
        <label className="field field-check" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={s.reminderEnabled} onChange={(e) => up((d) => void (d.reminderEnabled = e.target.checked))} />
          前日リマインドを送る（毎日18時ごろ、翌日に予約がある方へメール。送信元のGmailは管理画面で連携）
        </label>
        {!personal && (
          <p className="muted small">メールアドレスを入れると、<b>空き時間はこの担当者のカレンダーだけで判定</b>します（連携アカウントの他の予定は見ません。この予約アプリで入った予約どうしは重なりません）。予約が入るたびに担当者にもGoogleカレンダーの招待が届きます。担当者のカレンダーは、連携アカウントに「すべての予定の詳細」で共有しておいてください。</p>
        )}
      </section>

      {!personal && (
      <section className="card pad">
        <h2>受付時間</h2>
        <div className="mode-pick">
          <label className="field field-check">
            <input type="radio" name="am" checked={s.availabilityMode !== "keyword"} onChange={() => up((d) => void (d.availabilityMode = "weekly"))} />
            曜日ごとの受付時間で受け付ける
          </label>
          <label className="field field-check">
            <input type="radio" name="am" checked={s.availabilityMode === "keyword"} onChange={() => up((d) => void (d.availabilityMode = "keyword"))} />
            Googleカレンダーに
            <input
              className="kw"
              value={s.availabilityKeyword}
              onChange={(e) => up((d) => void ((d.availabilityKeyword = e.target.value), (d.availabilityMode = "keyword")))}
            />
            と入っている予定の時間だけ受け付ける
          </label>
        </div>
        {s.availabilityMode === "keyword" ? (
          <p className="muted small">
            {s.hostEmail ? "担当者のカレンダー" : "連携しているGoogleカレンダー"}で、題名に「{s.availabilityKeyword || "伏見"}」が入った予定の時間だけ予約できます（例：「伏見 10:00〜18:00」）。その時間帯でも、同じカレンダーにほかの予定が入っているところは予約できません。終日の「{s.availabilityKeyword || "伏見"}」予定の日は、下の曜日ごとの受付時間（未設定の曜日は10:00〜19:00）で受け付けます。
          </p>
        ) : (
          <p className="muted small">曜日ごとに受け付ける時間帯。「＋時間帯」で昼休みを分けるなど複数設定できます。Googleカレンダーに予定がある時間は予約できません（題名に「{s.availabilityKeyword || "伏見"}」が入った予定は無視します）。</p>
        )}
        <HoursEditor hours={s.weeklyHours} edit={(f) => up((d) => f(d.weeklyHours))} />
      </section>
      )}

      {personal && (
        <section className="card pad">
          <div className="section-head">
            <h2>店舗</h2>
            <button className="btn sm" onClick={() => up((d) => void d.stores.push(newStore(d.stores.length + 1, d.weeklyHours)))}>＋ 店舗を追加</button>
          </div>
          <p className="muted small">お客様は予約ページで店舗を選びます。受付時間は店舗ごとに決めます（その時間の中で、担当トレーナーの誰かが空いていれば予約できます）。</p>
          {s.stores.length === 0 && <p className="muted">まだ店舗がありません。</p>}
          {s.stores.map((st, i) => (
            <div key={i} className="menu-edit" style={{ borderLeftColor: st.active ? "var(--accent)" : "#ccc" }}>
              <div className="menu-form">
                <label className="field">
                  店舗名
                  <input value={st.name} onChange={(e) => up((d) => void (d.stores[i].name = e.target.value))} />
                </label>
                <label className="field">
                  住所（予約の案内・カレンダーに載ります）
                  <input value={st.address} onChange={(e) => up((d) => void (d.stores[i].address = e.target.value))} />
                </label>
                <label className="field field-check">
                  <input type="checkbox" checked={st.active} onChange={(e) => up((d) => void (d.stores[i].active = e.target.checked))} />
                  予約ページに出す
                </label>
                <div className="field full">
                  受付時間
                  <HoursEditor hours={st.weeklyHours} edit={(f) => up((d) => f(d.stores[i].weeklyHours))} />
                </div>
                <div className="field full menu-actions">
                  <button
                    className="link danger-text small"
                    onClick={() => {
                      if (confirm(`「${st.name}」を削除しますか？（保存するまで確定しません）`)) up((d) => void d.stores.splice(i, 1));
                    }}
                  >
                    この店舗を削除
                  </button>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {personal && (
        <section className="card pad">
          <div className="section-head">
            <h2>トレーナー</h2>
            <button className="btn sm" onClick={() => up((d) => void d.trainers.push(newTrainer(d.trainers.length + 1)))}>＋ トレーナーを追加</button>
          </div>
          <p className="muted small">
            予約が入ると、その時間に空いているトレーナーに自動で割り当てます（その日の予約が少ない人から）。メールアドレスを入れると、そのトレーナーのGoogleカレンダーの予定とかぶる時間は割り当てず、予約の招待も届きます（カレンダーは連携アカウントに「予定の表示（時間枠のみ）」以上で共有してください）。
          </p>
          {s.trainers.length === 0 && <p className="muted">まだトレーナーがいません。</p>}
          {s.trainers.map((t, i) => (
            <div key={i} className="menu-edit" style={{ borderLeftColor: t.active ? "var(--accent)" : "#ccc" }}>
              <div className="menu-form">
                <label className="field">
                  名前
                  <input value={t.name} onChange={(e) => up((d) => void (d.trainers[i].name = e.target.value))} />
                </label>
                <label className="field">
                  メールアドレス（Googleカレンダー）
                  <input type="email" value={t.email} onChange={(e) => up((d) => void (d.trainers[i].email = e.target.value))} />
                </label>
                <label className="field field-check">
                  <input type="checkbox" checked={t.active} onChange={(e) => up((d) => void (d.trainers[i].active = e.target.checked))} />
                  予約を受ける
                </label>
                <div className="field full">
                  担当する店舗
                  <div className="chips">
                    {s.stores.length === 0 && <span className="muted small">先に店舗を追加してください</span>}
                    {s.stores.map((st) => (
                      <label key={st.id} className="chip">
                        <input
                          type="checkbox"
                          checked={t.storeIds.includes(st.id)}
                          onChange={(e) =>
                            up((d) => {
                              const ids = new Set(d.trainers[i].storeIds);
                              if (e.target.checked) ids.add(st.id);
                              else ids.delete(st.id);
                              d.trainers[i].storeIds = [...ids];
                            })
                          }
                        />
                        {st.name || "（名前なし）"}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="field full menu-actions">
                  <button
                    className="link danger-text small"
                    onClick={() => {
                      if (confirm(`「${t.name}」を削除しますか？（保存するまで確定しません）`)) up((d) => void d.trainers.splice(i, 1));
                    }}
                  >
                    このトレーナーを削除
                  </button>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="card pad">
        <h2>休業日</h2>
        <p className="muted small">この日は予約を受け付けません（祝日・お休みなど）。</p>
        <div className="chips">
          {s.blockedDates.length === 0 && <span className="muted">なし</span>}
          {s.blockedDates.map((d) => (
            <span key={d} className="chip">
              {d}
              <button className="x" aria-label="削除" onClick={() => up((x) => void (x.blockedDates = x.blockedDates.filter((y) => y !== d)))}>×</button>
            </span>
          ))}
        </div>
        <div className="row-inline">
          <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <button
            className="btn sm"
            disabled={!newDate}
            onClick={() => {
              up((x) => void (x.blockedDates = [...new Set([...x.blockedDates, newDate])].sort()));
              setNewDate("");
            }}
          >
            追加
          </button>
        </div>
      </section>

      <section className="card pad">
        <div className="section-head">
          <h2>予約メニュー</h2>
          <button
            className="btn sm"
            onClick={() => {
              up((d) => void d.eventTypes.push(newMenu(d.eventTypes.length + 1)));
              setOpen(s.eventTypes.length);
            }}
          >
            ＋ メニューを追加
          </button>
        </div>
        {s.eventTypes.map((m, i) => (
          <div key={i} className="menu-edit" style={{ borderLeftColor: m.color }}>
            <button className="menu-edit-head" onClick={() => setOpen(open === i ? null : i)}>
              <strong>{m.name || "（名前なし）"}</strong>
              <span className="muted small">
                {m.durationMinutes}分・/{m.slug}
                {!m.active && "・非公開"}
              </span>
              <span className="muted">{open === i ? "▲" : "▼"}</span>
            </button>
            {open === i && (
              <div className="menu-form">
                <label className="field full">
                  メニュー名
                  <input value={m.name} onChange={(e) => upMenu(i, (x) => void (x.name = e.target.value))} />
                </label>
                <label className="field full">
                  説明（予約ページの左側に表示）
                  <textarea rows={5} value={m.description} onChange={(e) => upMenu(i, (x) => void (x.description = e.target.value))} />
                </label>
                <label className="field">
                  料金（円・税込。空なら表示しない）
                  <input type="number" min={0} step={100} value={m.price ?? ""} onChange={(e) => upMenu(i, (x) => void (x.price = e.target.value === "" ? null : +e.target.value))} />
                </label>
                <label className="field">
                  料金の前に付ける言葉（例：初回）
                  <input value={m.priceLabel ?? ""} onChange={(e) => upMenu(i, (x) => void (x.priceLabel = e.target.value))} />
                </label>
                <label className="field">
                  所要時間（分）
                  <input type="number" min={5} step={5} value={m.durationMinutes} onChange={(e) => upMenu(i, (x) => void (x.durationMinutes = +e.target.value))} />
                </label>
                <label className="field">
                  開始時刻の刻み（分）
                  <select value={m.intervalMinutes} onChange={(e) => upMenu(i, (x) => void (x.intervalMinutes = +e.target.value))}>
                    {[10, 15, 20, 30, 60].map((v) => <option key={v} value={v}>{v}分ごと</option>)}
                  </select>
                </label>
                <label className="field">
                  前の予定との間隔（分）
                  <input type="number" min={0} step={5} value={m.bufferBeforeMinutes} onChange={(e) => upMenu(i, (x) => void (x.bufferBeforeMinutes = +e.target.value))} />
                </label>
                <label className="field">
                  後の予定との間隔（分）
                  <input type="number" min={0} step={5} value={m.bufferAfterMinutes} onChange={(e) => upMenu(i, (x) => void (x.bufferAfterMinutes = +e.target.value))} />
                </label>
                <div className="field">
                  予約の締切
                  <select
                    value={m.minNoticeDays != null ? "days" : "hours"}
                    onChange={(e) => upMenu(i, (x) => void (x.minNoticeDays = e.target.value === "days" ? 2 : null))}
                  >
                    <option value="hours">時間で（開始の◯時間前まで）</option>
                    <option value="days">日にちで（◯日後の予約から受付）</option>
                  </select>
                  {m.minNoticeDays != null ? (
                    <span className="inline-num">
                      今日から
                      <input type="number" min={0} max={60} value={m.minNoticeDays} onChange={(e) => upMenu(i, (x) => void (x.minNoticeDays = Math.max(0, +e.target.value || 0)))} />
                      日後の予約から（{m.minNoticeDays === 0 ? "今日から" : m.minNoticeDays === 1 ? "明日から" : m.minNoticeDays === 2 ? "明後日から" : `${m.minNoticeDays}日後から`}。時刻は関係なし）
                    </span>
                  ) : (
                    <span className="inline-num">
                      開始の
                      <input type="number" min={0} step={0.5} value={noticeHours(m)} onChange={(e) => upMenu(i, (x) => void (x.minNoticeMinutes = Math.round(+e.target.value * 60)))} />
                      時間前まで{m.minNoticeMinutes >= 1440 && `（＝${Math.round((m.minNoticeMinutes / 1440) * 10) / 10}日前）`}
                    </span>
                  )}
                </div>
                <label className="field">
                  いつまで予約できるか
                  <select value={m.fields.windowMonths == null ? "days" : String(m.fields.windowMonths)} onChange={(e) => upMenu(i, (x) => { const v = e.target.value; if (v === "days") delete x.fields.windowMonths; else x.fields.windowMonths = +v; })}>
                    <option value="days">日数で決める</option>
                    <option value="0">今月末まで</option>
                    <option value="1">来月末まで（今月と来月）</option>
                    <option value="2">再来月末まで</option>
                  </select>
                </label>
                {m.fields.windowMonths == null && (
                  <label className="field">
                    何日先まで予約できるか
                    <input type="number" min={1} value={m.bookingWindowDays} onChange={(e) => upMenu(i, (x) => void (x.bookingWindowDays = +e.target.value))} />
                  </label>
                )}
                <label className="field">
                  場所
                  <select
                    value={m.location.type}
                    onChange={(e) =>
                      upMenu(i, (x) => {
                        const t = e.target.value;
                        x.location = t === "zoom" ? { type: "zoom", url: "" } : t === "in_person" ? { type: "in_person", address: "" } : t === "phone" ? { type: "phone" } : { type: "google_meet" };
                      })
                    }
                  >
                    <option value="google_meet">Google Meet（自動発行）</option>
                    <option value="zoom">Zoom（固定URL）</option>
                    <option value="in_person">対面</option>
                    <option value="phone">電話</option>
                  </select>
                </label>
                {m.location.type === "zoom" && (
                  <label className="field">
                    Zoom URL
                    <input value={m.location.url} onChange={(e) => upMenu(i, (x) => void (x.location = { type: "zoom", url: e.target.value }))} />
                  </label>
                )}
                {m.location.type === "in_person" && (
                  <label className="field">
                    住所
                    <input value={m.location.address} onChange={(e) => upMenu(i, (x) => void (x.location = { type: "in_person", address: e.target.value }))} />
                  </label>
                )}
                <label className="field">
                  電話番号の入力
                  <select value={m.fields.phone ?? "required"} onChange={(e) => upMenu(i, (x) => void (x.fields.phone = e.target.value as NonNullable<Menu["fields"]["phone"]>))}>
                    <option value="required">必須</option><option value="optional">任意</option><option value="hidden">表示しない</option>
                  </select>
                </label>
                <label className="field">
                  会社名の入力
                  <select value={m.fields.company} onChange={(e) => upMenu(i, (x) => void (x.fields.company = e.target.value as Menu["fields"]["company"]))}>
                    <option value="optional">任意</option><option value="required">必須</option><option value="hidden">表示しない</option>
                  </select>
                </label>
                <label className="field">
                  メッセージの入力
                  <select value={m.fields.message} onChange={(e) => upMenu(i, (x) => void (x.fields.message = e.target.value as Menu["fields"]["message"]))}>
                    <option value="optional">任意</option><option value="required">必須</option><option value="hidden">表示しない</option>
                  </select>
                </label>
                <label className="field">
                  URL名（半角英数字）
                  <input value={m.slug} onChange={(e) => upMenu(i, (x) => void (x.slug = e.target.value.toLowerCase()))} />
                </label>
                <div className="field">
                  色
                  <div className="colors">
                    {COLORS.map((c) => (
                      <button key={c} className={`color ${m.color === c ? "on" : ""}`} style={{ background: c }} aria-label={c} onClick={() => upMenu(i, (x) => void (x.color = c))} />
                    ))}
                  </div>
                </div>
                <label className="field field-check">
                  <input type="checkbox" checked={m.active} onChange={(e) => upMenu(i, (x) => void (x.active = e.target.checked))} />
                  予約ページに表示する
                </label>
                <div className="field full menu-actions">
                  <button
                    className="link danger-text small"
                    onClick={() => {
                      if (confirm(`「${m.name}」を削除しますか？（保存するまで確定しません）`)) {
                        up((d) => void d.eventTypes.splice(i, 1));
                        setOpen(null);
                      }
                    }}
                  >
                    このメニューを削除
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="card pad">
        <h2>予約が入ったときにお客様へ送るメール</h2>
        <label className="field field-check">
          <input type="checkbox" checked={s.bookingMail.enabled} onChange={(e) => up((d) => void (d.bookingMail.enabled = e.target.checked))} />
          予約が入ったらすぐ、お客様にこのメールを送る（振込先のご案内など。送信元は前日リマインドと同じGmail）
        </label>
        {s.bookingMail.enabled && (
          <div className="menu-form" style={{ padding: "8px 0 0" }}>
            <label className="field full">
              件名
              <input value={s.bookingMail.subject} onChange={(e) => up((d) => void (d.bookingMail.subject = e.target.value))} />
            </label>
            <label className="field full">
              本文
              <textarea rows={16} value={s.bookingMail.body} onChange={(e) => up((d) => void (d.bookingMail.body = e.target.value))} />
            </label>
            <p className="muted small full">
              次の言葉は予約の内容に置き換わります：{"{名前} {日時} {メニュー} {店舗} {担当} {料金} {支払期限}（予約日の前日 23:59） {キャンセルURL} {チーム名}"}
            </p>
          </div>
        )}
      </section>

      <div className="save-bar">
        {msg && <span className={msg.ok ? "ok" : "err"}>{msg.text}</span>}
        <button className="btn" disabled={saving} onClick={save}>{saving ? "保存中…" : "保存する"}</button>
      </div>
    </div>
  );
}
