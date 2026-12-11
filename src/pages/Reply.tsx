// The guest's page, opened from a reply link (#/r/CODE) with no sign-in. Shows the functions
// the family is invited to and lets them say how many are coming to each, plus a note.
// Invariants: everything shown comes from the view the planners chose; what the guest sends is
// checked again on the planners' side (effectiveReplies), so this page only needs to be kind.
// Failure modes: an unknown, closed or replaced link shows one plain message; too many requests
// (429) asks to try again in a minute; other errors show with a retry.
import { useEffect, useState } from "react";
import { ApiError, guestReply } from "../api";
import { shortDate, type GuestReply, type GuestView } from "../data";

function isView(v: unknown): v is GuestView {
  const x = v as GuestView;
  return !!x && x.v === 1 && typeof x.family === "string" && Array.isArray(x.functions) && typeof x.max === "number";
}

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 404) return "This link isn't working any more. Please ask the family for a new one.";
  if (e instanceof ApiError && e.status === 429) return "Lots of people are replying right now. Please try again in a minute.";
  return "Something went wrong. Please try again.";
}

export function Reply({ code }: { code: string }) {
  const [view, setView] = useState<GuestView>();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [sentAt, setSentAt] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = () => {
    setError(undefined);
    guestReply
      .open(code)
      .then(({ view, reply, repliedAt }) => {
        if (!isView(view)) throw new Error("bad view");
        setView(view);
        const prev = reply as Partial<GuestReply> | undefined;
        // Keep only answers that still fit what they're invited to now (the family may have changed).
        if (prev?.counts && typeof prev.counts === "object") {
          const kept: Record<string, number> = {};
          for (const f of view.functions) {
            const n = (prev.counts as Record<string, unknown>)[f.id];
            if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= view.max) kept[f.id] = n;
          }
          setCounts(kept);
        }
        if (typeof prev?.note === "string") setNote(prev.note);
        setSentAt(repliedAt);
      })
      .catch((e) => setError(explain(e)));
  };
  useEffect(load, [code]);

  if (error && !view)
    return (
      <main className="guest">
        <div className="card">
          <p>{error}</p>
          <button onClick={load}>Try again</button>
        </div>
      </main>
    );
  if (!view) return <main className="guest loading">Opening your invitation…</main>;

  const answered = view.functions.every((f) => counts[f.id] !== undefined);

  async function send() {
    setBusy(true);
    setError(undefined);
    try {
      const reply: GuestReply = { v: 1, counts, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}) };
      const res = await guestReply.send(code, reply);
      setSentAt(res.repliedAt);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="guest">
      <p className="eyebrow">{view.hosts}</p>
      <h1>Namaste, {view.family}</h1>
      <p className="muted">Please tell us how many of you are coming to each function. You can change this later from the same link.</p>

      {view.functions.map((f) => (
        <article key={f.id} className="card">
          <p className="eyebrow">
            {shortDate(f.date)}
            {f.start ? ` · ${f.start}${f.end ? `–${f.end}` : ""}` : ""}
          </p>
          <h2>{f.name}</h2>
          {(f.venue || f.dress) && (
            <p className="muted">
              {f.venue && (f.mapLink?.startsWith("https://") ? <a href={f.mapLink} target="_blank" rel="noreferrer">{f.venue}</a> : f.venue)}
              {f.venue && f.dress ? " · " : ""}
              {f.dress && `Dress: ${f.dress}`}
            </p>
          )}
          <label>
            How many of you are coming?
            <select
              value={counts[f.id] === undefined ? "" : String(counts[f.id])}
              onChange={(e) => setCounts({ ...counts, [f.id]: Number(e.target.value) })}
            >
              <option value="" disabled>
                Choose
              </option>
              <option value="0">We can't come</option>
              {Array.from({ length: view.max }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </article>
      ))}

      <label>
        Anything we should know? (optional)
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Food, arrival, a question…" />
      </label>

      {error && <p className="error">{error}</p>}
      <button disabled={busy || !answered} onClick={() => void send()}>
        {busy ? "Sending…" : sentAt ? "Update our reply" : "Send our reply"}
      </button>
      {!answered && <p className="muted">Choose an answer for each function to send.</p>}
      {sentAt && !busy && <p className="success">Thank you! We have your reply from {new Date(sentAt).toLocaleString("en-IN")}.</p>}
    </main>
  );
}
