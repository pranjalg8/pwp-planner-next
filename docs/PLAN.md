# Plan

Approved by Pranjal on 11 Dec 2026 ("Start step 1"). Each step is a draft PR.

## Scope (first version)

Households and guests, replies per function, travel and pickups, rooms, functions with run sheets, vendors and payments, tasks, shagun register. Pranjal and Paridhi own it; family members get roles. The e-invite stays on the current invite site. Reminders are WhatsApp links the person taps (no WhatsApp API).

## Backend: core-services

| Need | core-services piece |
|---|---|
| Sign-in, family roles | Cognito pool + tenants-service (tenant `wedding`, per-app roles) |
| Data | db-service collections (below) |
| Photos, quotes, receipts | files-service (presigned S3) |
| Who changed what | audit-service |
| Read-only links for vendors | share-service (expiring, view-only) |
| Guests replying without an account | db-service reply boxes (core-services PR 15): a code per family, public `POST /reply/open` and `/reply/send`, throttled, no new stack (step 3) |

## Data model (db collections, one item per thing)

| Collection | Item |
|---|---|
| `families` | name, side (bride/groom/both), phone, city, members (name, adult/child, food), invited function ids, replies per function (how many coming; 0 = not coming), notes |
| `functions` | name, date, start/end, venue, map link, dress theme, notes, run sheet rows (time, what, who) |
| `travel` | one per family: family id, how many travelling, arrival and return (mode, train/flight number, when, station or airport, needs a pickup or drop, driver, car), notes. Drivers' lists are worked out from these, so there is no separate pickups collection |
| `rooms` | hotel, room no, family id (empty = not given out), beds, status (blocked/requested/confirmed), check-in/out, notes |
| `vendors` | name, category, quote, advance, paid, due dates, status |
| `tasks` | title, owner, due, done |
| `shagun` | family id, amount/item, thank-you sent |

Lists are small (a few hundred items), so pages load a whole collection and filter in the browser. Members and replies sit inside each family, and the run sheet inside each function, so one save covers one family or one function (changed in step 2 from separate guests, replies and runsheet collections).

## Build order

1. Repo, sign-in, empty pages (this PR)
2. Guests, households, functions
3. Guest reply links: reply boxes in core-services (PR 15 there, deployed with its two-run workflow) and the guest page `#/r/CODE` here. A guest's reply counts when it is newer than the family's last save here, so a later hand edit wins; counts are clamped to the family size. The guest sees the family name and its invited functions (date, time, venue, map, dress), never phone numbers or member names.
4. Travel, pickups, rooms
5. Vendors and money, tasks, shagun
6. Optional one-time copy of current planner data, only on Pranjal's yes

## Hosting and cost

Static build, no server of its own. The repo is public, so GitHub Pages serves it for free at https://pranjalg8.github.io/pwp-planner-next/ (`.github/workflows/pages.yml`; Pages has to be switched on once in the repo settings). The code holds no secrets and all data sits behind sign-in, so a public repo is safe. Backend use stays inside AWS free tiers; nothing with a fixed monthly fee. Expected extra cost: under $0.25 a month.
