// Shapes of the wedding data and a small hook to load and save a collection.
// Invariants: one db item per family and per function; members, replies and run sheet
// rows live inside their parent item, so a page needs one list call, not dozens.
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

export const COLLECTIONS = { families: "families", functions: "functions" } as const;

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
