// Functions: each function with its date, venue and dress theme, a live headcount from
// the Guests page (invited, coming, still to reply, food split, children) and a run sheet
// of what happens when and who owns it. The headcount is what the caterer needs.
// Failure modes: load errors show a retry; save errors stay in the editor. Deleting a
// function leaves its id on families, where it is simply ignored.
import { useMemo, useState } from "react";
import {
  byDateTime,
  COLLECTIONS,
  headcount,
  newId,
  shortDate,
  useCollection,
  type Family,
  type RunItem,
  type WeddingFunction,
  withReplies,
} from "../data";

const EMPTY: WeddingFunction = { name: "", date: "2027-02-14", runSheet: [] };

/** The list rows carry their db id; the saved item should not. */
function withoutId({ id: _id, ...rest }: { id: string } & WeddingFunction): WeddingFunction {
  return rest;
}

export function Functions() {
  const functions = useCollection<WeddingFunction>(COLLECTIONS.functions);
  const families = useCollection<Family>(COLLECTIONS.families);
  const [editing, setEditing] = useState<{ id: string; data: WeddingFunction }>();

  const fns = useMemo(
    () => (functions.items ?? []).map((d) => ({ id: d.id, ...d.data })).sort(byDateTime),
    [functions.items],
  );
  const fams = useMemo(() => (families.items ?? []).map(withReplies), [families.items]);

  if (functions.error || families.error)
    return (
      <section>
        <h1>Functions</h1>
        <p className="error">{functions.error ?? families.error}</p>
        <button onClick={() => void Promise.all([functions.reload(), families.reload()])}>Try again</button>
      </section>
    );
  if (!functions.items || !families.items) return <p className="muted">Loading functions…</p>;

  return (
    <section>
      <div className="row between">
        <h1>Functions</h1>
        <button onClick={() => setEditing({ id: newId(), data: EMPTY })}>Add function</button>
      </div>

      {editing && (
        <FunctionEditor
          key={editing.id}
          initial={editing.data}
          isNew={!fns.some((f) => f.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={async (data) => {
            await functions.save(editing.id, data);
            setEditing(undefined);
          }}
          onDelete={async () => {
            await functions.remove(editing.id);
            setEditing(undefined);
          }}
        />
      )}

      {fns.length === 0 && (
        <div className="card">
          <p>No functions yet. Add each one with its date and venue, then build its run sheet.</p>
        </div>
      )}

      {fns.map((f) => {
        const h = headcount(fams, f.id);
        return (
          <article key={f.id} className="card">
            <div className="row between">
              <div>
                <p className="eyebrow">
                  {shortDate(f.date)}
                  {f.start ? ` · ${f.start}${f.end ? `–${f.end}` : ""}` : ""}
                </p>
                <h2>{f.name}</h2>
              </div>
              <button className="link" onClick={() => setEditing({ id: f.id, data: { ...EMPTY, ...withoutId(f) } })}>
                Edit
              </button>
            </div>
            {(f.venue || f.dress) && (
              <p className="muted">
                {f.venue && (f.mapLink ? <a href={f.mapLink} target="_blank" rel="noreferrer">{f.venue}</a> : f.venue)}
                {f.venue && f.dress ? " · " : ""}
                {f.dress && `Dress: ${f.dress}`}
              </p>
            )}
            <div className="stats">
              <div className="stat"><strong>{h.coming}</strong> coming</div>
              <div className="stat"><strong>{h.waiting}</strong> families to reply</div>
              <div className="stat"><strong>{h.invitedPeople}</strong> people invited ({h.invitedFamilies} families)</div>
            </div>
            {h.coming > 0 && (
              <p className="muted">
                Food: {h.food.veg} veg, {h.food.jain} Jain, {h.food["non-veg"]} non-veg · {h.children} children
              </p>
            )}
            {f.runSheet.length > 0 && (
              <table className="runsheet">
                <tbody>
                  {[...f.runSheet]
                    .sort((a, b) => a.time.localeCompare(b.time))
                    .map((r, i) => (
                      <tr key={i}>
                        <td>{r.time}</td>
                        <td>{r.what}</td>
                        <td className="muted">{r.owner}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
            {f.notes && <p className="muted">{f.notes}</p>}
          </article>
        );
      })}
    </section>
  );
}

function FunctionEditor({
  initial,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: WeddingFunction;
  isNew: boolean;
  onSave: (f: WeddingFunction) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}) {
  const [f, setF] = useState<WeddingFunction>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<WeddingFunction>) => setF((prev) => ({ ...prev, ...patch }));
  const setRow = (i: number, patch: Partial<RunItem>) =>
    set({ runSheet: f.runSheet.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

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
        void run(() => onSave({ ...f, name: f.name.trim(), runSheet: f.runSheet.filter((r) => r.what.trim()) }));
      }}
    >
      <h2>{isNew ? "Add function" : f.name}</h2>
      <div className="grid2">
        <label>
          Name
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Haldi" required />
        </label>
        <label>
          Date
          <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} required />
        </label>
        <label>
          Starts
          <input type="time" value={f.start ?? ""} onChange={(e) => set({ start: e.target.value })} />
        </label>
        <label>
          Ends
          <input type="time" value={f.end ?? ""} onChange={(e) => set({ end: e.target.value })} />
        </label>
        <label>
          Venue
          <input value={f.venue ?? ""} onChange={(e) => set({ venue: e.target.value })} />
        </label>
        <label>
          Map link
          <input type="url" value={f.mapLink ?? ""} onChange={(e) => set({ mapLink: e.target.value })} placeholder="https://maps.app.goo.gl/…" />
        </label>
        <label>
          Dress theme
          <input value={f.dress ?? ""} onChange={(e) => set({ dress: e.target.value })} placeholder="Yellow" />
        </label>
      </div>

      <h3>Run sheet</h3>
      {f.runSheet.map((r, i) => (
        <div key={i} className="member">
          <input type="time" value={r.time} onChange={(e) => setRow(i, { time: e.target.value })} aria-label="Time" />
          <input value={r.what} onChange={(e) => setRow(i, { what: e.target.value })} placeholder="What happens" aria-label="What happens" />
          <input value={r.owner ?? ""} onChange={(e) => setRow(i, { owner: e.target.value })} placeholder="Who" aria-label="Who owns it" />
          <button type="button" className="link" onClick={() => set({ runSheet: f.runSheet.filter((_, j) => j !== i) })}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => set({ runSheet: [...f.runSheet, { time: f.start ?? "", what: "" }] })}>
        + Add row
      </button>

      <label>
        Notes for family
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
            Delete function
          </button>
        )}
      </div>
    </form>
  );
}
