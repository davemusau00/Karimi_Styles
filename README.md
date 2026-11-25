# Karimi Styles — The Living Atelier

This handoff contains the working Karimi Styles storefront, client area and Studio, plus a buildout scaffold for the features in the original blueprint. The baseline is production source commit `360e5aeaf7dc1cc4665064d6563f5b7e66d902e0` from public Site version 2.


## DEPLOYMENT 
karimi.davemusau.co.ke
A
38.247.142.209
NON DESTRUCTIVELY DEPLOY TO THE VPS ALONG SIDE PREEXISTING STACKS 
## Run the current app

Use Node.js 22.13 or newer. The included app and tests use built-in Node modules and require zero third-party packages.

```sh
npm run check
npm run dev
```

Open [http://127.0.0.1:3000/](http://127.0.0.1:3000/). Open **Studio** in the top bar to enter the local owner session. The development adapter assigns a local owner for testing and binds to loopback by default. Use fictional records in local work. The preview keeps enquiry and booking data in `.openai/local/atelier.sqlite`. Uploaded photos use a preview-only in-memory bucket and clear when that preview process closes.

| Command | Result |
|---|---|
| `npm test` | Tests the working app’s API, access, payments, calendar and publishing |
| `npm run test:scaffold` | Applies proposed schemas in a fresh in-memory database and checks the planned routes and constraints |
| `npm run build` | Builds the working Worker and bundled assets in `dist/server/index.js` |
| `npm run check` | Runs both test suites, builds the Worker and checks its syntax |

## Start building with Codex

1. Open this folder as the Codex workspace. [AGENTS.md](AGENTS.md) gives Codex the project rules and the first handoff prompt.
2. Use [docs/CODEX_BUILDOUT.md](docs/CODEX_BUILDOUT.md) to select a release and work through its end-to-end acceptance criteria.
3. Use [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) to locate the current app and the proposed module for each feature.
4. Follow [docs/DATA_AND_RELEASE.md](docs/DATA_AND_RELEASE.md) before adding a migration or publishing anything. [docs/QA_ACCEPTANCE.md](docs/QA_ACCEPTANCE.md) defines the release checks.
5. Refer to [the original blueprint](docs/reference/Karimi_Styles_Living_Atelier_Blueprint.pdf) for brand direction, operating decisions and the original product brief.

The working application lives in `frontend/` and `worker/`. The future routes, types, workflows and schema proposals live in `scaffold/`. The build uses the existing `drizzle/` migration. Introduce each scaffold schema to the deployable migration sequence when its feature is ready.

This portable source has a hosting manifest example and no live project identity, database copy, client records or credentials. Local operation requires no hosting configuration. Apply future changes to a deliberately selected checkout before publishing.
