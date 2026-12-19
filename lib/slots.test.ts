import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlots, isSlotAvailable } from "./slots.ts";
import type { EventType } from "../config/booking.config.ts";

const ev: EventType = {
  slug: "t", name: "t", description: "", durationMinutes: 60, intervalMinutes: 15,
  bufferBeforeMinutes: 15, bufferAfterMinutes: 0, minNoticeMinutes: 0, bookingWindowDays: 30,
  location: { type: "google_meet" }, color: "#000", fields: { company: "optional", message: "optional" },
};
const rules = {
  timeZone: "Asia/Tokyo",
  weeklyHours: { 0: [], 1: [{ start: "10:00", end: "12:00" }], 2: [], 3: [], 4: [], 5: [], 6: [] } as any,
  blockedDates: [] as string[],
};
const now = new Date("2026-11-29T00:00:00+09:00"); // 日曜
const jst = (s: string) => new Date(s + "+09:00");

test("営業時間内に15分刻みで60分枠", () => {
  const r = computeSlots(ev, rules, [], "2026-11-30", "2026-11-30", now);
  assert.deepEqual(r["2026-11-30"].map((s) => new Date(s).toISOString()), [
    jst("2026-11-30T10:00").toISOString(), jst("2026-11-30T10:15").toISOString(), jst("2026-11-30T10:30").toISOString(),
    jst("2026-11-30T10:45").toISOString(), jst("2026-11-30T11:00").toISOString(),
  ]);
});

test("休みの曜日は空", () => {
  assert.deepEqual(computeSlots(ev, rules, [], "2026-12-01", "2026-12-01", now)["2026-12-01"], []);
});

test("既存予定と前バッファ15分を避ける", () => {
  const busy = [{ start: jst("2026-11-30T10:00"), end: jst("2026-11-30T10:30") }];
  const r = computeSlots(ev, rules, busy, "2026-11-30", "2026-11-30", now)["2026-11-30"];
  // 10:30 開始は前15分(10:15〜)が予定と重なるので不可、10:45 から
  assert.equal(r[0], jst("2026-11-30T10:45").toISOString());
  assert.equal(r.length, 2);
});

test("最短予約時間と予約可能期間", () => {
  const n = jst("2026-11-30T09:50");
  const r = computeSlots({ ...ev, minNoticeMinutes: 30 }, rules, [], "2026-11-30", "2026-11-30", n)["2026-11-30"];
  assert.equal(r[0], jst("2026-11-30T10:30").toISOString());
  const far = computeSlots({ ...ev, bookingWindowDays: 3 }, rules, [], "2026-12-07", "2026-12-07", now)["2026-12-07"];
  assert.deepEqual(far, []);
});

test("isSlotAvailable", () => {
  assert.equal(isSlotAvailable(ev, rules, [], jst("2026-11-30T10:15").toISOString(), now), true);
  assert.equal(isSlotAvailable(ev, rules, [], jst("2026-11-30T10:10").toISOString(), now), false);
});

// ---- キーワード（伏見）モード ----
import { splitByKeyword } from "./availability.ts";

const evs = (list: [string, string, string, boolean?][]) =>
  list.map(([summary, s, e, allDay]) =>
    allDay
      ? { summary, start: new Date(s + "T00:00:00+09:00"), end: new Date(e + "T00:00:00+09:00"), allDay: true, startDate: s, endDate: e, busy: true, mine: false }
      : { summary, start: jst(s), end: jst(e), allDay: false, busy: true, mine: false },
  );
const s2 = { timeZone: "Asia/Tokyo", weeklyHours: rules.weeklyHours };

test("伏見の予定の時間だけ予約でき、ほかの予定とは重ならない", () => {
  const av = splitByKeyword(evs([["伏見", "2026-12-02T13:00", "2026-12-02T17:00"], ["歯医者", "2026-12-02T14:00", "2026-12-02T15:00"]]), "伏見", s2);
  const ev2 = { ...ev, bufferBeforeMinutes: 0 };
  const r = computeSlots(ev2, rules, av.busy, "2026-12-01", "2026-12-02", now, av.windows);
  assert.deepEqual(r["2026-12-01"], []); // 伏見がない日は0
  assert.deepEqual(r["2026-12-02"].map((x) => new Date(x).toISOString()), [
    jst("2026-12-02T13:00").toISOString(), // 13:00-14:00
    jst("2026-12-02T15:00").toISOString(), jst("2026-12-02T15:15").toISOString(), jst("2026-12-02T15:30").toISOString(), jst("2026-12-02T15:45").toISOString(), jst("2026-12-02T16:00").toISOString(),
  ]);
});

test("終日の伏見はその曜日の受付時間、題名は部分一致、予約アプリの予定は対象外", () => {
  const list = evs([["【伏見】出勤", "2026-11-30", "2026-12-01", true]]);
  list.push({ summary: "転職相談 - 伏見太郎様", start: jst("2026-12-03T10:00"), end: jst("2026-12-03T11:00"), allDay: false, busy: true, mine: true });
  const av = splitByKeyword(list, "伏見", s2);
  const r = computeSlots(ev, rules, av.busy, "2026-11-30", "2026-12-03", now, av.windows);
  assert.equal(r["2026-11-30"].length, 5); // 月曜 10:00-12:00 の設定で 60分×15分刻み
  assert.deepEqual(r["2026-12-03"], []);
});

// ---- パーソナル：トレーナー複数・自動割り当て ----
import { chooseTrainer, unionSlots } from "./personal.ts";

test("誰か1人でも空いていれば枠が出て、空いている人に割り当てる（その日の予約が少ない人を優先）", () => {
  const menu = { ...ev, bufferBeforeMinutes: 0, active: true };
  const r2 = { timeZone: "Asia/Tokyo", weeklyHours: { ...rules.weeklyHours, 1: [{ start: "10:00", end: "12:00" }] } as any, blockedDates: [] };
  const tA = { id: "a", name: "A", email: "", storeIds: ["s1"], active: true };
  const tB = { id: "b", name: "B", email: "", storeIds: ["s1"], active: true };
  const busy = { a: [{ start: jst("2026-11-30T10:00"), end: jst("2026-11-30T11:00") }], b: [{ start: jst("2026-11-30T11:00"), end: jst("2026-11-30T12:00") }] };
  const slots = unionSlots(menu, r2, [tA, tB], busy, "2026-11-30", "2026-11-30", now)["2026-11-30"];
  // A は 11:00 のみ、B は 10:00 のみ → 合わせて 10:00 と 11:00（10:15〜10:45 は2人とも埋まり）
  assert.deepEqual(slots, [jst("2026-11-30T10:00").toISOString(), jst("2026-11-30T11:00").toISOString()]);
  assert.equal(chooseTrainer(menu, r2, [tA, tB], busy, [], jst("2026-11-30T10:00").toISOString(), now)?.id, "b");
  assert.equal(chooseTrainer(menu, r2, [tA, tB], busy, [], jst("2026-11-30T11:00").toISOString(), now)?.id, "a");
  assert.equal(chooseTrainer(menu, r2, [tA, tB], busy, [], jst("2026-11-30T10:30").toISOString(), now), null);
  // 2人とも空いている時間は、その日の予約が少ない人
  const free = { a: [], b: [] };
  const booked = [{ trainerId: "a", start: jst("2026-11-30T15:00"), end: jst("2026-11-30T16:00") }];
  assert.equal(chooseTrainer(menu, r2, [tA, tB], free, booked, jst("2026-11-30T10:00").toISOString(), now)?.id, "b");
  assert.equal(chooseTrainer(menu, r2, [tA, tB], free, [], jst("2026-11-30T10:00").toISOString(), now)?.id, "a");
});

test("日にちで締め切る：明後日以降なら今日の23:59でも取れる、今日・明日は取れない", () => {
  const ev2 = { ...ev, minNoticeDays: 2, minNoticeMinutes: 0, bufferBeforeMinutes: 0 };
  const lateNight = jst("2026-11-28T23:59"); // 土曜の23:59
  const r = computeSlots(ev2, rules, [], "2026-11-29", "2026-11-30", lateNight);
  assert.deepEqual(r["2026-11-29"], []); // 明日（日曜）は不可（そもそも休みだが日付でも弾く）
  assert.equal(r["2026-11-30"][0], jst("2026-11-30T10:00").toISOString()); // 明後日（月曜）10:00 は取れる（約10時間後でもOK）
  const sunday = jst("2026-11-29T09:00");
  assert.deepEqual(computeSlots(ev2, rules, [], "2026-11-30", "2026-11-30", sunday)["2026-11-30"], []); // 日曜から見て月曜は明日 → 不可
});

test("windowMonths=1 なら来月末まで", async () => {
  const { lastBookableDate } = await import("./time.ts");
  assert.equal(lastBookableDate("2026-12-19", 30, 1), "2027-01-31");
  assert.equal(lastBookableDate("2026-12-19", 30, 0), "2026-12-31");
  assert.equal(lastBookableDate("2027-01-31", 30, 1), "2027-02-28");
  assert.equal(lastBookableDate("2026-12-19", 30, null), "2027-01-18");
});
