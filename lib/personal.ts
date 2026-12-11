// パーソナル予約：店舗ごとの受付時間 × トレーナーの空きで枠を作り、予約時に空いているトレーナーを自動で割り当てる
import { trainerBookings } from "./bookingsDb.ts";
import { busyByCalendar } from "./google.ts";
import type { Menu, Settings, Store, Trainer } from "./settings.ts";
import { computeSlots, isSlotAvailable, type Interval, type SlotRules } from "./slots.ts";
import { localDateStr } from "./time.ts";

export function activeStores(s: Settings): Store[] {
  return s.stores.filter((st) => st.active);
}

export function findStore(s: Settings, id: string): Store | undefined {
  return activeStores(s).find((st) => st.id === id);
}

export function trainersFor(s: Settings, storeId: string): Trainer[] {
  return s.trainers.filter((t) => t.active && t.storeIds.includes(storeId));
}

export function storeRules(s: Settings, store: Store): SlotRules {
  return { timeZone: s.timeZone, weeklyHours: store.weeklyHours, blockedDates: s.blockedDates };
}

type Booked = { trainerId: string; start: Date; end: Date };

/** トレーナーごとの予定あり時間（この予約サイトの予約＋トレーナーのGoogleカレンダー。カレンダーが見られなければ予約だけ） */
export async function trainerBusy(trainers: Trainer[], min: Date, max: Date): Promise<{ busy: Record<string, Interval[]>; booked: Booked[] }> {
  const booked = await trainerBookings(trainers.map((t) => t.id), min, max);
  const emails = trainers.map((t) => t.email).filter(Boolean);
  const cal = await busyByCalendar(emails, min, max).catch((e) => {
    console.error("trainer freeBusy failed", e);
    return {} as Record<string, Interval[]>;
  });
  const busy: Record<string, Interval[]> = {};
  for (const t of trainers) {
    busy[t.id] = [
      ...booked.filter((b) => b.trainerId === t.id).map((b) => ({ start: b.start, end: b.end })),
      ...(t.email ? cal[t.email] ?? [] : []),
    ];
  }
  return { busy, booked };
}

/** 枠の一覧：店舗の受付時間内で、担当トレーナーの誰か1人でも空いていれば出す */
export function unionSlots(
  ev: Menu,
  rules: SlotRules,
  trainers: Trainer[],
  busy: Record<string, Interval[]>,
  from: string,
  to: string,
  now = new Date(),
): Record<string, string[]> {
  const out: Record<string, Set<string>> = {};
  for (const t of trainers) {
    const r = computeSlots(ev, rules, busy[t.id] ?? [], from, to, now);
    for (const [day, list] of Object.entries(r)) {
      out[day] ??= new Set();
      list.forEach((x) => out[day].add(x));
    }
  }
  // トレーナーがいない店舗でも日付のキーはそろえる
  const empty = computeSlots(ev, rules, [], from, to, now);
  const res: Record<string, string[]> = {};
  for (const day of Object.keys(empty)) res[day] = [...(out[day] ?? [])].sort();
  return res;
}

/** その時間に空いているトレーナーから1人選ぶ：その日の予約が少ない人 → 登録順 */
export function chooseTrainer(
  ev: Menu,
  rules: SlotRules,
  trainers: Trainer[],
  busy: Record<string, Interval[]>,
  booked: Booked[],
  startIso: string,
  now = new Date(),
): Trainer | null {
  const day = localDateStr(new Date(startIso), rules.timeZone);
  const free = trainers.filter((t) => isSlotAvailable(ev, rules, busy[t.id] ?? [], startIso, now));
  if (!free.length) return null;
  const load = (t: Trainer) => booked.filter((b) => b.trainerId === t.id && localDateStr(b.start, rules.timeZone) === day).length;
  return free.map((t, i) => ({ t, i, n: load(t) })).sort((a, b) => a.n - b.n || a.i - b.i)[0].t;
}
