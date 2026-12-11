# pwp-planner-next

Our own wedding planner, built from scratch. The backend is [core-services](https://github.com/pranjalg8/core-services) on AWS (us-west-2): Cognito sign-in, the document store, files, audit, roles and share links. This app is only the web front end; it holds no secrets.

It runs beside the current planner (`pwp-wedding-app`) and invite site (`pwp-wedding-invite`) and does not touch either, or their data.

## Run it

```bash
npm ci
npm run dev        # http://localhost:5180
npm run build      # typecheck + production build into dist/
```

## Where it's hosted

Every push to `main` publishes the app to GitHub Pages at https://pranjalg8.github.io/pwp-planner-next/ (`.github/workflows/pages.yml`). Guest reply links point there, as `#/r/CODE`. Pages has to be switched on once in the repo's settings, with **GitHub Actions** as the source.

Sign-in needs a core-services account in the `wedding` tenant (a tenant-admin invites people; Cognito emails a temporary password, and the app asks for a new one on first sign-in).

## Layout

| File | What it does |
|---|---|
| `src/config.ts` | core-services ids and API URLs, the tenant name, the first wedding day |
| `src/auth.ts` | Cognito sign-in, ID token |
| `src/api.ts` | the only module that calls the APIs |
| `src/App.tsx`, `src/routes.ts` | shell, navigation, hash routes |
| `src/pages/` | one file per page |
| `docs/PLAN.md` | scope, data model, build order, cost |

Conventions follow core-services: every file opens with a header comment (purpose, invariants, failure modes), no dependency without a current use.
