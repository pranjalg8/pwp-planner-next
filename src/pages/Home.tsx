// Home: a countdown to the wedding week and who is signed in. Later steps add
// "what needs you today" here (replies awaited, payments due, late tasks).
import type { Identity } from "../auth";
import { FIRST_DAY } from "../config";

function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00+05:30`).getTime();
  return Math.max(0, Math.ceil((target - Date.now()) / 86_400_000));
}

export function Home({ me }: { me: Identity }) {
  const days = daysUntil(FIRST_DAY);
  return (
    <section>
      <p className="eyebrow">Paridhi weds Pranjal</p>
      <h1>{days} days to go</h1>
      <p className="muted">Signed in as {me.email}{me.groups.includes("tenant-admin") ? " (owner)" : ""}.</p>
      <div className="card">
        <h2>What's coming</h2>
        <p>This is the first version: sign-in and the empty pages. Each page fills in as it's built.</p>
      </div>
    </section>
  );
}
