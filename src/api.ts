// The one module that knows core-services URLs and attaches the ID token.
// Invariants: never send tenantId/clientId (the platform reads them from the token);
// errors come back as { error: { code, message } }. Failure modes: 401 = signed out or
// expired, 403 = this person may not do that (don't retry), anything else is thrown.
import { API } from "./config";
import { getIdToken } from "./auth";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(base: keyof typeof API, path: string, init: RequestInit = {}): Promise<T> {
  const token = await getIdToken();
  const res = await fetch(`${API[base]}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    throw new ApiError(res.status, e.code ?? "unknown", e.message ?? res.statusText);
  }
  return body as T;
}

/** A stored document as core-services returns it; our fields live in `data`. */
export interface Doc<T> {
  id: string;
  createdAt: string;
  updatedAt: string;
  data: T;
  /** The latest reply a guest sent through this item's reply link (any JSON; check before use). */
  reply?: Record<string, unknown>;
  repliedAt?: string;
}

const itemPath = (collection: string, id?: string) =>
  `/collections/${encodeURIComponent(collection)}/items${id ? `/${encodeURIComponent(id)}` : ""}`;

/**
 * Document store: one collection per kind of thing (families, functions, vendors, ...).
 * Collection names and ids must match /^[A-Za-z0-9_.-]{1,64}$/. list() follows the
 * cursor until done, since a wedding has a few hundred items at most.
 */
export const db = {
  async list<T>(collection: string): Promise<Doc<T>[]> {
    const all: Doc<T>[] = [];
    let cursor: string | undefined;
    do {
      const q = new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) });
      const page = await call<{ items: Doc<T>[]; nextCursor?: string }>("db", `${itemPath(collection)}?${q}`);
      all.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    return all;
  },
  get: <T>(collection: string, id: string) => call<Doc<T>>("db", itemPath(collection, id)),
  put: <T>(collection: string, id: string, data: T) =>
    call<Doc<T>>("db", itemPath(collection, id), { method: "PUT", body: JSON.stringify(data) }),
  remove: (collection: string, id: string) => call<void>("db", itemPath(collection, id), { method: "DELETE" }),
};

/** Who am I, which tenant, and what may I do (core-services tenants /integration). */
export const integration = () =>
  call<{ tenantId: string; clientId: string; access?: { admin: boolean; permissions: string[] } }>(
    "tenants",
    "/integration",
  );

/** The owner's side of an item's reply link (core-services db reply boxes). */
export interface ReplyBox {
  code: string; // "XXXX-XXXX-XXXX"
  view: Record<string, unknown>;
  reply?: Record<string, unknown>;
  repliedAt?: string;
}
const boxPath = (collection: string, id: string) =>
  `/reply-boxes/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`;
export const replyBox = {
  /** Creates the link or updates what the guest sees; keeps the same code unless rotate. */
  put: (collection: string, id: string, view: object, rotate = false) =>
    call<ReplyBox>("db", boxPath(collection, id), { method: "PUT", body: JSON.stringify({ view, ...(rotate ? { rotate } : {}) }) }),
  get: (collection: string, id: string) => call<ReplyBox>("db", boxPath(collection, id)),
  close: (collection: string, id: string) => call<void>("db", boxPath(collection, id), { method: "DELETE" }),
};

/**
 * The guest's side: no sign-in, the code is the only credential. Every bad code is a 404;
 * 429 means too many requests right now (the route is throttled for everyone).
 */
async function publicCall<T>(path: string, body: object): Promise<T> {
  const res = await fetch(`${API.db}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json?.error ?? {};
    throw new ApiError(res.status, e.code ?? "unknown", e.message ?? res.statusText);
  }
  return json as T;
}
export const guestReply = {
  open: (code: string) =>
    publicCall<{ view: Record<string, unknown>; reply?: Record<string, unknown>; repliedAt?: string }>("/reply/open", { code }),
  send: (code: string, reply: object) =>
    publicCall<{ reply: Record<string, unknown>; repliedAt: string }>("/reply/send", { code, reply }),
};
