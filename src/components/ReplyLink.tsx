// The reply link for one family: make it, copy it, open WhatsApp with it, make a new one, or
// close it. The code is a credential (whoever has it can reply for this family), so it is shown
// only here, to signed-in planners, and never stored in the family's data.
// Failure modes: core-services errors show inline; nothing is sent to anyone from here. The
// WhatsApp button only opens WhatsApp with a ready message for the planner to send themselves.
import { useEffect, useState } from "react";
import { ApiError, replyBox, type ReplyBox } from "../api";
import { HOSTS } from "../config";
import { buildGuestView, COLLECTIONS, type Family, type WeddingFunction } from "../data";

export function replyUrl(code: string): string {
  return `${location.origin}${location.pathname}#/r/${code}`;
}

export function ReplyLink({
  familyId,
  family,
  functions,
  onFirstLink,
}: {
  familyId: string;
  family: Family;
  functions: ({ id: string } & WeddingFunction)[];
  /** Called once when a link is first made, so the family can remember it has one. */
  onFirstLink: () => Promise<void>;
}) {
  const [box, setBox] = useState<ReplyBox | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!family.replyLink) return setBox(null);
    replyBox
      .get(COLLECTIONS.families, familyId)
      .then(setBox)
      .catch((e) => (e instanceof ApiError && e.status === 404 ? setBox(null) : setError(String(e.message ?? e))));
  }, [familyId, family.replyLink]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const make = (rotate: boolean) =>
    run(async () => {
      const b = await replyBox.put(COLLECTIONS.families, familyId, buildGuestView(family, functions, HOSTS), rotate);
      if (!family.replyLink) await onFirstLink();
      setBox(b);
    });

  if (box === undefined && family.replyLink) return <p className="muted">Loading reply link…</p>;

  if (!box)
    return (
      <div className="replylink">
        <p className="muted">Make a link this family can open to tell you who's coming, with no sign-in.</p>
        <button type="button" disabled={busy || family.invited.length === 0} onClick={() => void make(false)}>
          {busy ? "Making…" : "Make reply link"}
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    );

  const url = replyUrl(box.code);
  const digits = (family.phone ?? "").replace(/\D/g, "");
  const message = `Namaste! Please tell us who from your family is coming to our wedding functions: ${url}\n\n${HOSTS}`;
  const wa = `https://wa.me/${digits.length >= 10 ? (digits.length === 10 ? `91${digits}` : digits) : ""}?text=${encodeURIComponent(message)}`;

  return (
    <div className="replylink">
      <div className="linkbox">
        <code>{url}</code>
      </div>
      <div className="row">
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              },
              () => setError("Couldn't copy. Select the link above and copy it by hand."),
            )
          }
        >
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="button secondary" href={wa} target="_blank" rel="noreferrer">
          Open in WhatsApp
        </a>
        <button type="button" className="link" disabled={busy} onClick={() => void make(false)}>
          Update what they see
        </button>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            if (confirm("Make a new link? The old link stops working.")) void make(true);
          }}
        >
          New link
        </button>
        <button
          type="button"
          className="link danger"
          disabled={busy}
          onClick={() => {
            if (confirm("Close this link? It stops working; replies already in stay."))
              void run(async () => {
                await replyBox.close(COLLECTIONS.families, familyId);
                setBox(null);
              });
          }}
        >
          Close link
        </button>
      </div>
      {box.repliedAt && (
        <p className="muted">Last reply through the link: {new Date(box.repliedAt).toLocaleString("en-IN")}</p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
