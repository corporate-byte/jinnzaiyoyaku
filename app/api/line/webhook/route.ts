import { NextRequest, NextResponse } from "next/server";
import { addTarget, lineReply, removeTarget, verifyLineSignature } from "@/lib/line.ts";

export const dynamic = "force-dynamic";

type Src = { type: "group" | "room" | "user"; groupId?: string; roomId?: string; userId?: string };
type Ev = { type: string; replyToken?: string; source?: Src; message?: { type: string; text?: string } };

const idOf = (s: Src) => s.groupId ?? s.roomId ?? s.userId ?? "";

// LINE公式アカウントの Webhook。グループに招待・友だち追加で通知先に登録、「解除」で外す
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (!verifyLineSignature(body, req.headers.get("x-line-signature"))) return new NextResponse("bad signature", { status: 401 });
  const { events = [] } = JSON.parse(body) as { events?: Ev[] };
  for (const ev of events) {
    const src = ev.source;
    if (!src) continue;
    const id = idOf(src);
    try {
      const text = ev.message?.type === "text" ? (ev.message.text ?? "").replace(/\s/g, "") : "";
      const personal = /パーソナル/.test(text);
      const mendan = /面談/.test(text);
      const isOff = /(解除|停止|止め|やめ|オフ)/.test(text);
      const isOn = !isOff && /(登録|通知|受け取|オン)/.test(text);
      const reply = (t: string) => (ev.replyToken ? lineReply(ev.replyToken, t) : Promise.resolve());
      const HELP =
        "このグループで受け取る通知を送ってください。\n・面談予約の通知 →「面談登録」\n・パーソナル予約の通知 →「パーソナル登録」\n（やめるときは「面談解除」「パーソナル解除」）";
      if (ev.type === "join" || ev.type === "follow") {
        await reply(`招待ありがとうございます。\n${HELP}`);
      } else if (ev.type === "leave" || ev.type === "unfollow") {
        await removeTarget(id);
      } else if ((mendan && isOn) || text === "登録" || text === "通知登録") {
        await addTarget(id, src.type, "mendan");
        await reply("✅ 面談予約の通知先に登録しました。\n予約・キャンセルがあるとここにお知らせします。（やめるときは「面談解除」）");
      } else if (personal && isOn) {
        await addTarget(id, src.type, "personal");
        await reply("✅ パーソナル予約の通知先に登録しました。\n予約・キャンセルがあるとここにお知らせします。（やめるときは「パーソナル解除」）");
      } else if ((mendan && isOff) || text === "解除" || text === "通知解除") {
        await removeTarget(id, "mendan");
        await reply("面談予約の通知を止めました。（また受け取るときは「面談登録」）");
      } else if (personal && isOff) {
        await removeTarget(id, "personal");
        await reply("パーソナル予約の通知を止めました。（また受け取るときは「パーソナル登録」）");
      } else if (text === "通知の使い方" || text === "ヘルプ") {
        await reply(HELP);
      }
    } catch (e) {
      console.error("LINE webhook error", e);
    }
  }
  return NextResponse.json({ ok: true });
}
