// Travel & stay: who arrives and leaves when, the pickups and drops that need a car, each
// driver's list for the day, and the rooms by hotel.
// Invariants: one trip per family (travel collection) and one item per room (rooms
// collection); both point at a family by id. Pickups live on the trip's legs, so a driver's
// list is always worked out from the trips, never kept as a copy that can drift.
// Failure modes: load errors show a retry; save errors stay in the editor. A trip or room
// whose family was deleted shows as "Unknown family" and can be fixed or removed.
import { useMemo, useState } from "react";
import {
  COLLECTIONS,
  newId,
  shortDate,
  shortDateTime,
  useCollection,
  type Family,
  type Leg,
  type Mode,
  type Room,
  type RoomStatus,
  type Trip,
} from "../data";

type Tab = "travel" | "drivers" | "rooms";
type FamilyRow = { id: string } & Family;

const MODES: Mode[] = ["train", "flight", "car", "bus"];
const STATUSES: RoomStatus[] = ["blocked", "requested", "confirmed"];
const UNASSIGNED = "No driver yet";

/** One stop for a driver: a pickup on arrival or a drop on departure. */
interface Run {
  tripId: string;
  kind: "pickup" | "drop";
  leg: Leg;
  family: string;
  phone?: string;
  people: number;
}

export function Stay() {
  const travel = useCollection<Trip>(COLLECTIONS.travel);
  const rooms = useCollection<Room>(COLLECTIONS.rooms);
  const families = useCollection<Family>(COLLECTIONS.families);
  const [tab, setTab] = useState<Tab>("travel");

  const fams = useMemo(
    () => (families.items ?? []).map((d) => ({ id: d.id, ...d.data })).sort((a, b) => a.name.localeCompare(b.name)),
    [families.items],
  );
  const famById = useMemo(() => new Map(fams.map((f) => [f.id, f])), [fams]);

  const error = travel.error ?? rooms.error ?? families.error;
  if (error)
    return (
      <section>
        <h1>Travel & stay</h1>
        <p className="error">{error}</p>
        <button onClick={() => void Promise.all([travel.reload(), rooms.reload(), families.reload()])}>Try again</button>
      </section>
    );
  if (!travel.items || !rooms.items || !families.items) return <p className="muted">Loading travel and rooms…</p>;

  const trips = travel.items.map((d) => ({ id: d.id, ...d.data }));
  const roomRows = rooms.items.map((d) => ({ id: d.id, ...d.data }));

  return (
    <section>
      <h1>Travel & stay</h1>
      <div className="tabs" role="tablist">
        {(
          [
            ["travel", "Arrivals & returns"],
            ["drivers", "Drivers"],
            ["rooms", "Rooms"],
          ] as const
        ).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab active" : "tab"} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "travel" && (
        <Travel
          trips={trips}
          fams={fams}
          famById={famById}
          onSave={(id, t) => travel.save(id, t).then(() => undefined)}
          onDelete={(id) => travel.remove(id)}
        />
      )}
      {tab === "drivers" && <Drivers trips={trips} famById={famById} />}
      {tab === "rooms" && (
        <Rooms
          rooms={roomRows}
          trips={trips}
          fams={fams}
          famById={famById}
          onSave={(id, r) => rooms.save(id, r).then(() => undefined)}
          onDelete={(id) => rooms.remove(id)}
        />
      )}
    </section>
  );
}

const familyName = (famById: Map<string, FamilyRow>, id?: string) => (id ? famById.get(id)?.name ?? "Unknown family" : "");

function legSummary(leg: Leg): string {
  const what = [leg.mode === "car" ? "By car" : `${leg.mode[0].toUpperCase()}${leg.mode.slice(1)}`, leg.number].filter(Boolean).join(" ");
  return [what, leg.place].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------- arrivals & returns

function Travel({
  trips,
  fams,
  famById,
  onSave,
  onDelete,
}: {
  trips: ({ id: string } & Trip)[];
  fams: FamilyRow[];
  famById: Map<string, FamilyRow>;
  onSave: (id: string, t: Trip) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<{ id: string; data: Trip }>();
  const withTrip = new Set(trips.map((t) => t.familyId));

  const legs = trips.flatMap((t) =>
    (["arrive", "depart"] as const).flatMap((k) => (t[k] ? [{ trip: t, kind: k, leg: t[k]! }] : [])),
  );
  const arriving = trips.filter((t) => t.arrive).reduce((n, t) => n + t.people, 0);
  const needCar = legs.filter((l) => l.leg.pickup);
  const noDriver = needCar.filter((l) => !l.leg.driver?.trim()).length;

  // Group every arrival and return by day, earliest first.
  const days = new Map<string, typeof legs>();
  for (const l of [...legs].sort((a, b) => a.leg.at.localeCompare(b.leg.at))) {
    const day = l.leg.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), l]);
  }

  const startNew = () => {
    const first = fams.find((f) => !withTrip.has(f.id)) ?? fams[0];
    if (!first) return;
    setEditing({
      id: newId(),
      data: { familyId: first.id, people: Math.max(first.members.length, 1), arrive: newLeg("2027-02-13T09:00") },
    });
  };

  return (
    <>
      <div className="row between">
        <div className="stats">
          <div className="stat"><strong>{trips.length}</strong> families travelling</div>
          <div className="stat"><strong>{arriving}</strong> people arriving</div>
          <div className="stat"><strong>{needCar.length}</strong> need a car</div>
          <div className="stat"><strong>{noDriver}</strong> without a driver</div>
        </div>
        <button disabled={fams.length === 0} onClick={startNew}>Add travel</button>
      </div>
      {fams.length === 0 && <p className="muted">Add families on the Guests page first.</p>}

      {editing && (
        <TripEditor
          key={editing.id}
          initial={editing.data}
          fams={fams}
          taken={withTrip}
          isNew={!trips.some((t) => t.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={async (t) => {
            await onSave(editing.id, t);
            setEditing(undefined);
          }}
          onDelete={async () => {
            await onDelete(editing.id);
            setEditing(undefined);
          }}
        />
      )}

      {legs.length === 0 && fams.length > 0 && (
        <div className="card">
          <p>No travel yet. Add each family's arrival and return, and tick when they need a car.</p>
        </div>
      )}

      {[...days].map(([day, items]) => (
        <div key={day}>
          <h3>{shortDate(day)}</h3>
          <ul className="list">
            {items.map(({ trip, kind, leg }) => (
              <li key={`${trip.id}-${kind}`}>
                <button className="rowbtn" onClick={() => setEditing({ id: trip.id, data: withoutId(trip) })}>
                  <div className="row between">
                    <strong>
                      {leg.at.slice(11, 16)} · {familyName(famById, trip.familyId)}
                    </strong>
                    <span className="muted">
                      {kind === "arrive" ? "Arrives" : "Leaves"} · {trip.people} {trip.people === 1 ? "person" : "people"}
                    </span>
                  </div>
                  <span className="muted">{legSummary(leg)}</span>
                  {leg.pickup && (
                    <div className="chips">
                      <span className={leg.driver?.trim() ? "chip yes" : "chip wait"}>
                        {kind === "arrive" ? "Pickup" : "Drop"}: {leg.driver?.trim() || UNASSIGNED}
                        {leg.car ? ` · ${leg.car}` : ""}
                      </span>
                    </div>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

function newLeg(at: string): Leg {
  return { mode: "train", at, pickup: true };
}

function withoutId<T extends { id: string }>({ id: _id, ...rest }: T): Omit<T, "id"> {
  return rest;
}

function TripEditor({
  initial,
  fams,
  taken,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Trip;
  fams: FamilyRow[];
  taken: Set<string>;
  isNew: boolean;
  onSave: (t: Trip) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}) {
  const [t, setT] = useState<Trip>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<Trip>) => setT((prev) => ({ ...prev, ...patch }));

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

  const clash = t.familyId !== initial.familyId && taken.has(t.familyId);
  const ok = !!t.familyId && t.people >= 1 && (t.arrive || t.depart) && !clash && legOk(t.arrive) && legOk(t.depart);

  return (
    <form
      className="card editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) void run(() => onSave(clean(t)));
      }}
    >
      <h2>{isNew ? "Add travel" : "Edit travel"}</h2>
      <div className="grid2">
        <label>
          Family
          <select value={t.familyId} onChange={(e) => set({ familyId: e.target.value })}>
            {!fams.some((f) => f.id === t.familyId) && <option value={t.familyId}>Unknown family</option>}
            {fams.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
                {taken.has(f.id) && f.id !== initial.familyId ? " (has travel)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          How many travelling
          <input type="number" min={1} value={t.people} onChange={(e) => set({ people: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
      </div>
      {clash && <p className="error">This family already has travel. Edit that one instead.</p>}

      <LegEditor title="Arrival" leg={t.arrive} fallbackAt="2027-02-13T09:00" onChange={(arrive) => set({ arrive })} pickupLabel="Needs a pickup" />
      <LegEditor title="Return" leg={t.depart} fallbackAt="2027-02-16T12:00" onChange={(depart) => set({ depart })} pickupLabel="Needs a drop" />

      <label>
        Notes
        <textarea rows={2} value={t.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button disabled={busy || !ok}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="link" onClick={onCancel}>Cancel</button>
        {!isNew && (
          <button
            type="button"
            className="link danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Remove this family's travel?")) void run(onDelete);
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

const legOk = (leg?: Leg) => !leg || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(leg.at);

/** Drops empty optional fields so the saved item stays small and tidy. */
function clean(t: Trip): Trip {
  const leg = (l?: Leg): Leg | undefined => {
    if (!l) return undefined;
    const out: Leg = { mode: l.mode, at: l.at.slice(0, 16), pickup: l.pickup };
    for (const k of ["number", "place", "driver", "car"] as const) if (l[k]?.trim()) out[k] = l[k]!.trim();
    if (!l.pickup) {
      delete out.driver;
      delete out.car;
    }
    return out;
  };
  return {
    familyId: t.familyId,
    people: t.people,
    ...(t.arrive ? { arrive: leg(t.arrive) } : {}),
    ...(t.depart ? { depart: leg(t.depart) } : {}),
    ...(t.notes?.trim() ? { notes: t.notes.trim() } : {}),
  };
}

function LegEditor({
  title,
  leg,
  fallbackAt,
  pickupLabel,
  onChange,
}: {
  title: string;
  leg?: Leg;
  fallbackAt: string;
  pickupLabel: string;
  onChange: (leg?: Leg) => void;
}) {
  const set = (patch: Partial<Leg>) => leg && onChange({ ...leg, ...patch });
  return (
    <fieldset className="leg">
      <legend>
        <label className="check">
          <input type="checkbox" checked={!!leg} onChange={(e) => onChange(e.target.checked ? newLeg(fallbackAt) : undefined)} />
          {title}
        </label>
      </legend>
      {leg && (
        <>
          <div className="grid2">
            <label>
              By
              <select value={leg.mode} onChange={(e) => set({ mode: e.target.value as Mode })}>
                {MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {leg.mode === "flight" ? "Flight number" : leg.mode === "train" ? "Train number" : "Number (optional)"}
              <input value={leg.number ?? ""} onChange={(e) => set({ number: e.target.value })} />
            </label>
            <label>
              When
              <input type="datetime-local" value={leg.at} onChange={(e) => set({ at: e.target.value })} />
            </label>
            <label>
              {leg.mode === "flight" ? "Airport" : leg.mode === "train" ? "Station" : "Where"}
              <input value={leg.place ?? ""} onChange={(e) => set({ place: e.target.value })} />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={leg.pickup} onChange={(e) => set({ pickup: e.target.checked })} />
            {pickupLabel}
          </label>
          {leg.pickup && (
            <div className="grid2">
              <label>
                Driver
                <input value={leg.driver ?? ""} onChange={(e) => set({ driver: e.target.value })} placeholder="Leave empty if not decided" />
              </label>
              <label>
                Car
                <input value={leg.car ?? ""} onChange={(e) => set({ car: e.target.value })} placeholder="e.g. white Innova" />
              </label>
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------- drivers

/** Each driver's pickups and drops, by day and time, with a list ready to send them. */
function Drivers({ trips, famById }: { trips: ({ id: string } & Trip)[]; famById: Map<string, FamilyRow> }) {
  const runs: Run[] = trips.flatMap((t) => {
    const f = famById.get(t.familyId);
    const base = { tripId: t.id, family: f?.name ?? "Unknown family", phone: f?.phone, people: t.people };
    return [
      ...(t.arrive?.pickup ? [{ ...base, kind: "pickup" as const, leg: t.arrive }] : []),
      ...(t.depart?.pickup ? [{ ...base, kind: "drop" as const, leg: t.depart }] : []),
    ];
  });

  if (runs.length === 0)
    return (
      <div className="card">
        <p>No pickups or drops yet. Tick "Needs a pickup" or "Needs a drop" on a family's travel.</p>
      </div>
    );

  const byDriver = new Map<string, Run[]>();
  for (const r of [...runs].sort((a, b) => a.leg.at.localeCompare(b.leg.at))) {
    const name = r.leg.driver?.trim() || UNASSIGNED;
    byDriver.set(name, [...(byDriver.get(name) ?? []), r]);
  }
  // Unassigned first, so it's the first thing anyone sees.
  const order = [...byDriver.keys()].sort((a, b) => (a === UNASSIGNED ? -1 : b === UNASSIGNED ? 1 : a.localeCompare(b)));

  return (
    <>
      {order.map((name) => (
        <DriverCard key={name} name={name} runs={byDriver.get(name)!} />
      ))}
    </>
  );
}

function driverMessage(name: string, runs: Run[]): string {
  const lines = runs.map((r) =>
    [
      `${shortDateTime(r.leg.at)}: ${r.kind === "pickup" ? "Pick up" : "Drop"} ${r.family} (${r.people})`,
      r.kind === "pickup" ? `from ${r.leg.place || "?"}` : `to ${r.leg.place || "?"}`,
      r.leg.number ? `${r.leg.mode} ${r.leg.number}` : "",
      r.phone ? `phone ${r.phone}` : "",
      r.leg.car ? `car: ${r.leg.car}` : "",
    ]
      .filter(Boolean)
      .join(", "),
  );
  return `${name}, your wedding pickups and drops:\n\n${lines.join("\n")}`;
}

function DriverCard({ name, runs }: { name: string; runs: Run[] }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const text = driverMessage(name, runs);
  const unassigned = name === UNASSIGNED;
  return (
    <article className={unassigned ? "card notice" : "card"}>
      <div className="row between">
        <h2>{name}</h2>
        <span className="muted">
          {runs.length} {runs.length === 1 ? "trip" : "trips"}
        </span>
      </div>
      <table className="runsheet">
        <tbody>
          {runs.map((r) => (
            <tr key={`${r.tripId}-${r.kind}`}>
              <td>{shortDateTime(r.leg.at)}</td>
              <td>
                {r.kind === "pickup" ? "Pick up" : "Drop"} <strong>{r.family}</strong> ({r.people})
                <div className="muted">
                  {[legSummary(r.leg), r.phone, r.leg.car].filter(Boolean).join(" · ")}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!unassigned && (
        <div className="row">
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(
                () => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                },
                () => setError("Couldn't copy. Open it in WhatsApp instead."),
              )
            }
          >
            {copied ? "Copied" : "Copy list"}
          </button>
          <a className="button secondary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
            Open in WhatsApp
          </a>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </article>
  );
}

// ---------------------------------------------------------------- rooms

function Rooms({
  rooms,
  trips,
  fams,
  famById,
  onSave,
  onDelete,
}: {
  rooms: ({ id: string } & Room)[];
  trips: ({ id: string } & Trip)[];
  fams: FamilyRow[];
  famById: Map<string, FamilyRow>;
  onSave: (id: string, r: Room) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<{ id: string; data: Room }>();
  const hotels = [...new Set(rooms.map((r) => r.hotel))].sort();
  const roomed = new Set(rooms.map((r) => r.familyId).filter(Boolean));
  // Families arriving from out of town with no room yet.
  const needRoom = trips.filter((t) => t.arrive && !roomed.has(t.familyId));
  const count = (s: RoomStatus) => rooms.filter((r) => r.status === s).length;

  return (
    <>
      <div className="row between">
        <div className="stats">
          <div className="stat"><strong>{rooms.length}</strong> rooms</div>
          <div className="stat"><strong>{count("confirmed")}</strong> confirmed</div>
          <div className="stat"><strong>{count("requested")}</strong> requested</div>
          <div className="stat"><strong>{rooms.filter((r) => !r.familyId).length}</strong> not given out</div>
        </div>
        <button onClick={() => setEditing({ id: newId(), data: { hotel: hotels[0] ?? "", status: "blocked", checkIn: "2027-02-13", checkOut: "2027-02-16" } })}>
          Add room
        </button>
      </div>

      {needRoom.length > 0 && (
        <div className="card notice">
          <p>
            <strong>{needRoom.length}</strong> travelling {needRoom.length === 1 ? "family has" : "families have"} no room yet:{" "}
            {needRoom.map((t) => familyName(famById, t.familyId)).join(", ")}
          </p>
        </div>
      )}

      {editing && (
        <RoomEditor
          key={editing.id}
          initial={editing.data}
          hotels={hotels}
          fams={fams}
          isNew={!rooms.some((r) => r.id === editing.id)}
          onCancel={() => setEditing(undefined)}
          onSave={async (r) => {
            await onSave(editing.id, r);
            setEditing(undefined);
          }}
          onDelete={async () => {
            await onDelete(editing.id);
            setEditing(undefined);
          }}
        />
      )}

      {rooms.length === 0 && (
        <div className="card">
          <p>No rooms yet. Add each room you've blocked, then give it to a family.</p>
        </div>
      )}

      {hotels.map((h) => {
        const list = rooms.filter((r) => r.hotel === h).sort((a, b) => (a.number ?? "").localeCompare(b.number ?? "", "en", { numeric: true }));
        return (
          <article key={h} className="card">
            <div className="row between">
              <h2>{h}</h2>
              <span className="muted">
                {list.length} {list.length === 1 ? "room" : "rooms"}
              </span>
            </div>
            <ul className="list">
              {list.map((r) => (
                <li key={r.id}>
                  <button className="rowbtn" onClick={() => setEditing({ id: r.id, data: withoutId(r) })}>
                    <div className="row between">
                      <strong>
                        {r.number ? `Room ${r.number}` : "Room (no number yet)"}
                        {r.familyId ? ` · ${familyName(famById, r.familyId)}` : ""}
                      </strong>
                      <span className={r.status === "confirmed" ? "chip yes" : r.status === "requested" ? "chip wait" : "chip"}>{r.status}</span>
                    </div>
                    <span className="muted">
                      {[r.checkIn && r.checkOut ? `${shortDate(r.checkIn)} to ${shortDate(r.checkOut)}` : "", r.beds ? `${r.beds} beds` : "", r.notes]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </>
  );
}

function RoomEditor({
  initial,
  hotels,
  fams,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Room;
  hotels: string[];
  fams: FamilyRow[];
  isNew: boolean;
  onSave: (r: Room) => Promise<void>;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}) {
  const [r, setR] = useState<Room>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<Room>) => setR((prev) => ({ ...prev, ...patch }));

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

  const datesOk = !r.checkIn || !r.checkOut || r.checkIn <= r.checkOut;
  const ok = r.hotel.trim() !== "" && datesOk;

  return (
    <form
      className="card editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const out: Room = { hotel: r.hotel.trim(), status: r.status };
        if (r.number?.trim()) out.number = r.number.trim();
        if (r.familyId) out.familyId = r.familyId;
        if (r.beds) out.beds = r.beds;
        if (r.checkIn) out.checkIn = r.checkIn;
        if (r.checkOut) out.checkOut = r.checkOut;
        if (r.notes?.trim()) out.notes = r.notes.trim();
        void run(() => onSave(out));
      }}
    >
      <h2>{isNew ? "Add room" : "Edit room"}</h2>
      <div className="grid2">
        <label>
          Hotel
          <input list="hotels" value={r.hotel} onChange={(e) => set({ hotel: e.target.value })} />
          <datalist id="hotels">
            {hotels.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>
        </label>
        <label>
          Room number
          <input value={r.number ?? ""} onChange={(e) => set({ number: e.target.value })} placeholder="If the hotel has given one" />
        </label>
        <label>
          Family
          <select value={r.familyId ?? ""} onChange={(e) => set({ familyId: e.target.value || undefined })}>
            <option value="">Not given out yet</option>
            {r.familyId && !fams.some((f) => f.id === r.familyId) && <option value={r.familyId}>Unknown family</option>}
            {fams.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={r.status} onChange={(e) => set({ status: e.target.value as RoomStatus })}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Check in
          <input type="date" value={r.checkIn ?? ""} onChange={(e) => set({ checkIn: e.target.value || undefined })} />
        </label>
        <label>
          Check out
          <input type="date" value={r.checkOut ?? ""} onChange={(e) => set({ checkOut: e.target.value || undefined })} />
        </label>
        <label>
          Beds
          <input type="number" min={0} value={r.beds ?? ""} onChange={(e) => set({ beds: Number(e.target.value) || undefined })} />
        </label>
      </div>
      {!datesOk && <p className="error">Check out can't be before check in.</p>}
      <label>
        Notes
        <textarea rows={2} value={r.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button disabled={busy || !ok}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="link" onClick={onCancel}>Cancel</button>
        {!isNew && (
          <button
            type="button"
            className="link danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Remove this room?")) void run(onDelete);
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
