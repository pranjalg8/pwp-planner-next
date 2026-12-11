// Guests: every invited family, who is in it, which functions they're invited to and
// how many are coming to each. Replies can be typed in by hand here (for WhatsApp or
// phone replies); the public reply link comes in build step 3.
// Failure modes: load errors show a message with a retry; save errors stay in the editor.
import { useMemo, useState } from "react";
import type { Doc } from "../api";
import {
  byDateTime,
  COLLECTIONS,
  newId,
  shortDate,
  useCollection,
  type Family,
  type Member,
  type Side,
  type WeddingFunction,
} from "../data";

const EMPTY: Family = { name: "", side: "groom", members: [], invited: [], replies: {} };

export function Guests() {
  const families = useCollection<Family>(COLLECTIONS.families);
  const functions = useCollection<WeddingFunction>(COLLECTIONS.functions);
  const [editing, setEditing] = useState<{ id: string; data: Family }>();
  const [query, setQuery] = useState("");
  const [side, setSide] = useState<Side | "all">("all");
  const [fn, setFn] = useState<string>("all");
  const [waitingOnly, setWaitingOnly] = useState(false);

  const fns = useMemo(() => (functions.items ?? []).map((d) => ({ id: d.id, ...d.data })).sort(byDateTime), [functions.items]);
  // A deleted function's id can stay on a family; only live functions count as waiting.
  const live = useMemo(() => new Set(fns.map((f) => f.id)), [fns]);
  const awaits = (f: Family) => f.invited.some((id) => live.has(id) && f.replies[id] === undefined);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (families.items ?? [])
      .filter((d) => side === "all" || d.data.side === side)
      .filter((d) => fn === "all" || d.data.invited.includes(fn))
      .filter((d) => !waitingOnly || awaits(d.data))
      .filter(
        (d) =>
          !q ||
          d.data.name.toLowerCase().includes(q) ||
          d.data.city?.toLowerCase().includes(q) ||
          d.data.members.some((m) => m.name.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.data.name.localeCompare(b.data.name));
  }, [families.items, query, side, fn, waitingOnly, live]);

  if (families.error || functions.error)
    return (
      <section>
        <h1>Guests</h1>
        <p className="error">{families.error ?? functions.error}</p>
        <button onClick={() => void Promise.all([families.reload(), functions.reload()])}>Try again</button>
      </section>
    );
  if (!families.items || !functions.items) return <p className="muted">Loading guests…</p>;

  const all = families.items;
  const people = all.reduce((n, d) => n + d.data.members.length, 0);
  const waiting = all.filter((d) => awaits(d.data)).length;

  return (
    <section>
      <div className="row between">
        <h1>Guests</h1>
        <button onClick={() => setEditing({ id: newId(), data: { ...EMPTY, invited: fns.map((f) => f.id) } })}>Add family</button>
      </div>
      <div className="stats">
        <Stat n={all.length} label="families" />
        <Stat n={people} label="people" />
        <Stat n={waiting} label="still to reply" />
      </div>

      {editing && (
        <FamilyEditor
          key={editing.id}
          initial={editing.data}
          functions={fns}
          isNew={!all.some((d) => d.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={async (data) => {
            await families.save(editing.id, data);
            setEditing(undefined);
          }}
          onDelete={async () => {
            await families.remove(editing.id);
            setEditing(undefined);
          }}
        />
      )}

      <div className="filters">
        <input placeholder="Search name, city or person" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={side} onChange={(e) => setSide(e.target.value as Side | "all")}>
          <option value="all">Both sides</option>
          <option value="groom">Groom's side</option>
          <option value="bride">Bride's side</option>
          <option value="both">Shared</option>
        </select>
        <select value={fn} onChange={(e) => setFn(e.target.value)}>
          <option value="all">All functions</option>
          {fns.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={waitingOnly} onChange={(e) => setWaitingOnly(e.target.checked)} /> Still to reply
        </label>
      </div>

      {all.length === 0 ? (
        <div className="card">
          <p>No families yet. Add functions first, then add families and tick the functions they're invited to.</p>
        </div>
      ) : (
        <ul className="list">
          {shown.map((d) => (
            <FamilyRow key={d.id} doc={d} functions={fns} onOpen={() => setEditing({ id: d.id, data: d.data })} />
          ))}
          {shown.length === 0 && <li className="muted">No family matches these filters.</li>}
        </ul>
      )}
    </section>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="stat">
      <strong>{n}</strong> {label}
    </div>
  );
}

function FamilyRow({ doc, functions, onOpen }: { doc: Doc<Family>; functions: { id: string; name: string }[]; onOpen: () => void }) {
  const f = doc.data;
  return (
    <li>
      <button className="rowbtn" onClick={onOpen}>
        <span>
          <strong>{f.name}</strong>
          <span className="muted"> · {f.members.length} {f.members.length === 1 ? "person" : "people"}{f.city ? ` · ${f.city}` : ""}</span>
        </span>
        <span className="chips">
          {functions
            .filter((fn) => f.invited.includes(fn.id))
            .map((fn) => {
              const r = f.replies[fn.id];
              const cls = r === undefined ? "chip wait" : r === 0 ? "chip no" : "chip yes";
              return (
                <span key={fn.id} className={cls} title={fn.name}>
                  {fn.name}: {r === undefined ? "?" : r}
                </span>
              );
            })}
        </span>
      </button>
    </li>
  );
}

function FamilyEditor({
  initial,
  functions,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Family;
  functions: ({ id: string } & WeddingFunction)[];
  isNew: boolean;
  onSave: (f: Family) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}) {
  const [f, setF] = useState<Family>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<Family>) => setF((prev) => ({ ...prev, ...patch }));
  const setMember = (i: number, patch: Partial<Member>) =>
    set({ members: f.members.map((m, j) => (j === i ? { ...m, ...patch } : m)) });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form
      className="card editor"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => onSave({ ...f, name: f.name.trim(), members: f.members.filter((m) => m.name.trim()) }));
      }}
    >
      <h2>{isNew ? "Add family" : f.name}</h2>
      <div className="grid2">
        <label>
          Family name
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Sharma family (Jaipur)" required />
        </label>
        <label>
          Side
          <select value={f.side} onChange={(e) => set({ side: e.target.value as Side })}>
            <option value="groom">Groom's side</option>
            <option value="bride">Bride's side</option>
            <option value="both">Shared</option>
          </select>
        </label>
        <label>
          Phone (WhatsApp)
          <input value={f.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" placeholder="+91…" />
        </label>
        <label>
          City
          <input value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} />
        </label>
      </div>

      <h3>People</h3>
      {f.members.map((m, i) => (
        <div key={i} className="member">
          <input value={m.name} onChange={(e) => setMember(i, { name: e.target.value })} placeholder="Name" aria-label="Name" />
          <select value={m.age} onChange={(e) => setMember(i, { age: e.target.value as Member["age"] })} aria-label="Age group">
            <option value="adult">Adult</option>
            <option value="child">Child</option>
          </select>
          <select value={m.food} onChange={(e) => setMember(i, { food: e.target.value as Member["food"] })} aria-label="Food">
            <option value="veg">Veg</option>
            <option value="jain">Jain</option>
            <option value="non-veg">Non-veg</option>
          </select>
          <button type="button" className="link" onClick={() => set({ members: f.members.filter((_, j) => j !== i) })}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => set({ members: [...f.members, { name: "", age: "adult", food: "veg" }] })}>
        + Add person
      </button>

      <h3>Functions and replies</h3>
      {functions.length === 0 && <p className="muted">Add functions on the Functions page first.</p>}
      {functions.map((fn) => {
        const invited = f.invited.includes(fn.id);
        const r = f.replies[fn.id];
        return (
          <div key={fn.id} className="fnrow">
            <label className="check">
              <input
                type="checkbox"
                checked={invited}
                onChange={(e) => {
                  const replies = { ...f.replies };
                  if (!e.target.checked) delete replies[fn.id];
                  set({ invited: e.target.checked ? [...f.invited, fn.id] : f.invited.filter((x) => x !== fn.id), replies });
                }}
              />
              {fn.name} <span className="muted">{shortDate(fn.date)}</span>
            </label>
            {invited && (
              <select
                value={r === undefined ? "" : String(r)}
                aria-label={`Coming to ${fn.name}`}
                onChange={(e) => {
                  const replies = { ...f.replies };
                  if (e.target.value === "") delete replies[fn.id];
                  else replies[fn.id] = Number(e.target.value);
                  set({ replies });
                }}
              >
                <option value="">No reply yet</option>
                <option value="0">Not coming</option>
                {Array.from({ length: Math.max(f.members.length, r ?? 0, 1) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n} coming
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}

      <label>
        Notes
        <textarea value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} rows={2} />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="link" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        {!isNew && (
          <button
            type="button"
            className="link danger"
            disabled={busy}
            onClick={() => {
              if (confirm(`Delete ${f.name}? This can't be undone.`)) void run(onDelete);
            }}
          >
            Delete family
          </button>
        )}
      </div>
    </form>
  );
}
