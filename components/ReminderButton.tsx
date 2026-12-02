"use client";
import { useState } from "react";

export default function ReminderButton() {
  const [msg, setMsg] = useState("");
  return (
    <span>
      <button
        className="btn sm"
        onClick={async () => {
          if (!confirm("明日の予約の方に、今すぐリマインドのメールを送りますか？（送信済みの方には送りません）")) return;
          setMsg("送信中…");
          const r = await fetch("/api/cron/reminders", { method: "POST" });
          const j = await r.json().catch(() => ({}));
          setMsg(j.skipped ? j.skipped : r.ok || j.sent ? `✅ ${j.sent ?? 0}件送りました${j.failed ? `（失敗 ${j.failed}件：${(j.errors || []).join(" / ")}）` : ""}` : (j.errors || [j.error || "送れませんでした"]).join(" / "));
        }}
      >
        明日の分を今すぐ送る
      </button>
      {msg && <span className="small" style={{ marginLeft: 8 }}>{msg}</span>}
    </span>
  );
}
