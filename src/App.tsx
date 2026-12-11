// App shell: a guest reply link (#/r/CODE) opens the guest page with no sign-in; anything
// else signs the planner in, checks they belong to the wedding tenant, then shows the
// navigation and the current page. Failure modes: a signed-in account from another
// core-services tenant sees a clear notice instead of empty pages.
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { getIdentity, signOut, type Identity } from "./auth";
import { TENANT } from "./config";
import { NAV, useRoute, type PagePath } from "./routes";
import { SignIn } from "./SignIn";
import { Home } from "./pages/Home";
import { Placeholder } from "./pages/Placeholder";
import { Guests } from "./pages/Guests";
import { Functions } from "./pages/Functions";
import { Reply } from "./pages/Reply";

const PAGES: Record<PagePath, ComponentType<{ me: Identity }>> = {
  home: Home,
  guests: Guests,
  functions: Functions,
  stay: () => <Placeholder title="Travel & stay" step={4} items={["Who arrives when, by train, flight or car", "Pickups with driver and car", "Rooms: hotel, room number, confirmed or not"]} />,
  vendors: () => <Placeholder title="Vendors & money" step={5} items={["Quotes side by side", "Advance, paid and still due", "Budget by category"]} />,
  tasks: () => <Placeholder title="Tasks" step={5} items={["Checklist by week", "Who owns each task", "What is late"]} />,
  shagun: () => <Placeholder title="Shagun" step={5} items={["Gifts received, by family", "Thank-you notes sent"]} />,
};

/** A guest reply link (#/r/XXXX-XXXX-XXXX) opens the guest page with no sign-in. */
const REPLY_LINK = /^#\/r\/([A-Za-z0-9-]{12,20})$/;

export function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const code = hash.match(REPLY_LINK)?.[1];
  return code ? <Reply code={code} /> : <Planner />;
}

function Planner() {
  const [me, setMe] = useState<Identity | null | undefined>(undefined);
  const route = useRoute();
  const load = useCallback(() => getIdentity().then((i) => setMe(i ?? null)), []);
  useEffect(() => void load(), [load]);

  if (me === undefined) return <main className="loading">Loading…</main>;
  if (me === null) return <SignIn onDone={load} />;

  const Page = PAGES[route];
  return (
    <div className="shell">
      <header>
        <a href="#/home" className="brand">P <span>&</span> P</a>
        <nav>
          {NAV.map((n) => (
            <a key={n.path} href={`#/${n.path}`} className={n.path === route ? "active" : ""}>
              {n.label}
            </a>
          ))}
        </nav>
        <button
          className="link"
          onClick={() => {
            signOut();
            setMe(null);
          }}
        >
          Sign out
        </button>
      </header>
      <main>
        {me.tenantId !== TENANT ? (
          <div className="card notice">
            <h2>This account isn't set up for the wedding yet</h2>
            <p>
              You're signed in as {me.email}, but your account belongs to "{me.tenantId ?? "no tenant"}". Ask Pranjal to
              add you to the wedding planner.
            </p>
          </div>
        ) : (
          <Page me={me} />
        )}
      </main>
    </div>
  );
}
