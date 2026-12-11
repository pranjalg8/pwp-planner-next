// Shapes of the wedding data and a small hook to load and save a collection.
// Invariants: one db item per family, function, trip and room; members, replies and run sheet
// rows live inside their parent item, so a page needs one list call, not dozens. A trip or
// room points at a family by id; if the family is deleted it shows as "Unknown family".
// Ids are random UUIDs (allowed by core-services: /^[A-Za-z0-9_.-]{1,64}$/).
// Failure modes: a failed save leaves the old item on screen and shows the error.
import { useCallback, useEffect, useState } from "react";
import { db, type Doc } from "./api";

export type Side = "bride" | "groom" | "both";
export type AgeGroup = "adult" | "child";
export type Food = "veg" | "jain" | "non-veg";

export interface Member {
  name: string;
  age: AgeGroup;
  food: Food;
}

export interface Family {
  name: string;
  side: Side;
  phone?: string;
  city?: string;
  members: Member[];
  /** function ids this family is invited to */
  invited: string[];
  /** function id -> number of people coming (absent = no reply yet, 0 = not coming) */
  replies: Record<string, number>;
  notes?: string;
  /** True once a reply link exists, so saving the family also refreshes what the guest sees. */
  replyLink?: boolean;
}

export interface RunItem {
  time: string; // "18:30"
  what: string;
  owner?: string;
}

export interface WeddingFunction {
  name: string;
  date: string; // "2027-02-14"
  start?: string; // "18:30"
  end?: string;
  venue?: string;
  mapLink?: string;
  dress?: string;
  notes?: string;
  runSheet: RunItem[];
}

export type Mode = "train" | "flight" | "car" | "bus";

/** One way of a trip. `at` is local wedding time as "2027-02-13T09:40" (no time zone). */
export interface Leg {
  mode: Mode;
  number?: string; // train or flight number
  at: string;
  place?: string; // station, airport or address
  /** true = someone needs picking up (arrival) or dropping off (departure) */
  pickup: boolean;
  driver?: string;
  car?: string;
}

/** A family's travel: one item per family, arrival and return each optional. */
export interface Trip {
  familyId: string;
  people: number;
  arrive?: Leg;
  depart?: Leg;
  notes?: string;
}

export type RoomStatus = "blocked" | "requested" | "confirmed";

export interface Room {
  hotel: string;
  number?: string;
  /** the family staying here; empty = not given out yet */
  familyId?: string;
  beds?: number;
  status: RoomStatus;
  checkIn?: string; // "2027-02-13"
  checkOut?: string;
  notes?: string;
}

export const COLLECTIONS = { families: "families", functions: "functions", travel: "travel", rooms: "rooms" } as const;

export function newId(): string {
  return crypto.randomUUID();
}

/** Loads a whole collection; save/remove update the list in place after the API agrees. */
export function useCollection<T>(collection: string) {
  const [items, setItems] = useState<Doc<T>[]>();
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    try {
      setItems(await db.list<T>(collection));
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [collection]);

  useEffect(() => void reload(), [reload]);

  const save = useCallback(
    async (id: string, data: T) => {
      const saved = await db.put<T>(collection, id, data);
      setItems((prev) => {
        const rest = (prev ?? []).filter((d) => d.id !== id);
        return [...rest, saved];
      });
      return saved;
    },
    [collection],
  );

  const remove = useCallback(
    async (id: string) => {
      await db.remove(collection, id);
      setItems((prev) => (prev ?? []).filter((d) => d.id !== id));
    },
    [collection],
  );

  return { items, error, reload, save, remove };
}

export function byDateTime(a: WeddingFunction, b: WeddingFunction): number {
  return `${a.date} ${a.start ?? ""}`.localeCompare(`${b.date} ${b.start ?? ""}`);
}

/** "Sat 13 Feb" in Indian English, read as a calendar date with no time zone shift. */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Headcount for one function across all families. */
export function headcount(families: Family[], functionId: string) {
  let invitedFamilies = 0,
    invitedPeople = 0,
    repliedFamilies = 0,
    coming = 0,
    waiting = 0;
  const food: Record<Food, number> = { veg: 0, jain: 0, "non-veg": 0 };
  let children = 0;
  for (const f of families) {
    if (!f.invited.includes(functionId)) continue;
    invitedFamilies++;
    invitedPeople += f.members.length;
    const r = f.replies[functionId];
    if (r === undefined) {
      waiting++;
      continue;
    }
    repliedFamilies++;
    coming += r;
    // Food and kids: assume the first r members listed are the ones coming.
    for (const m of f.members.slice(0, r)) {
      food[m.food]++;
      if (m.age === "child") children++;
    }
  }
  return { invitedFamilies, invitedPeople, repliedFamilies, coming, waiting, food, children };
}

// ---- Guest reply links -----------------------------------------------------------
// What a guest sees (the reply box "view") and sends back (the "reply"). Both are versioned so
// an old link keeps working if the shape changes later. The view holds no phone number and no
// names of family members: anyone with the link can read it.

export interface GuestView {
  v: 1;
  hosts: string;
  family: string;
  /** Most people the family can say are coming to one function. */
  max: number;
  functions: { id: string; name: string; date: string; start?: string; end?: string; venue?: string; mapLink?: string; dress?: string }[];
}

export interface GuestReply {
  v: 1;
  /** function id -> how many are coming (0 = not coming) */
  counts: Record<string, number>;
  note?: string;
}

export function buildGuestView(family: Family, functions: ({ id: string } & WeddingFunction)[], hosts: string): GuestView {
  return {
    v: 1,
    hosts,
    family: family.name,
    max: Math.max(family.members.length, 1),
    functions: functions
      .filter((f) => family.invited.includes(f.id))
      .map(({ id, name, date, start, end, venue, mapLink, dress }) => ({ id, name, date, start, end, venue, mapLink, dress })),
  };
}

/**
 * The replies to show for a family. A guest's reply counts only when it is newer than the last
 * time the family was saved here, so a later hand edit (say, after a phone call) wins. Guest
 * numbers are untrusted: only invited functions count, and each is clamped to 0..family size.
 */
export function effectiveReplies(doc: Doc<Family>): Record<string, number> {
  const out = { ...doc.data.replies };
  const counts = (doc.reply as Partial<GuestReply> | undefined)?.counts;
  if (!counts || typeof counts !== "object" || !doc.repliedAt || doc.repliedAt <= doc.updatedAt) return out;
  const max = Math.max(doc.data.members.length, 1);
  for (const id of doc.data.invited) {
    const n = (counts as Record<string, unknown>)[id];
    if (typeof n === "number" && Number.isFinite(n)) out[id] = Math.min(max, Math.max(0, Math.floor(n)));
  }
  return out;
}

/** The family as the rest of the app should see it: guest replies merged in. */
export const withReplies = (doc: Doc<Family>): Family => ({ ...doc.data, replies: effectiveReplies(doc) });

/** A guest's note, if the latest guest reply is the one in effect. */
export function guestNote(doc: Doc<Family>): string | undefined {
  if (!doc.repliedAt || doc.repliedAt <= doc.updatedAt) return undefined;
  const note = (doc.reply as Partial<GuestReply> | undefined)?.note;
  return typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : undefined;
}

/** "Sat 13 Feb, 09:40" for a local "2027-02-13T09:40". */
export function shortDateTime(at: string): string {
  const [date, time] = at.split("T");
  return time ? `${shortDate(date)}, ${time.slice(0, 5)}` : shortDate(date);
}
