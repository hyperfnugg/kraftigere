# kraftigere

**Kraft** is our family's coordination tool: the one place for what we need to buy, plan and do. It starts with a shared shopping list and grows with what the family actually uses. Where it's heading is in [`ROADMAP.md`](ROADMAP.md).

## Principles

- **One place for the family.** Shared by default, synced across phones within seconds.
- **Built to change.** The roadmap shifts as ideas come up. Small steps, easy to undo or rework.
- **Low friction.** Installed on the home screen, one-tap Google sign-in, works offline.
- **Little backend to run.** Static frontend plus managed services. Cloud Functions only where a feature truly needs a server, as Oda does.
- **AI where it saves effort.** For planning and suggestions, never required for the basics.

## What it does today

- One shared shopping List, for signed-in Family Members only.
- Add an Entry, check it off, uncheck it, remove it.
- Changes appear on other phones within a few seconds.
- Installs to the home screen and works offline; changes sync when back online.
- Dinner for this week and next: Gemini names a dish for each day from the Family's Guidelines and Day Notes, and writes the Recipes when the Family asks. The Family adjusts the days, edits Recipes by hand or by instructing Gemini, and cooks from them: a Modernist Cuisine-style table of Steps on a tablet, stacked on a phone.
- Iverksett sends a week's Ingredients to the shopping List, one Entry per Ware with the dishes that need it, leaving out what's at home. Gemini matches Ingredients, and the Family's corrections are remembered.
- The Oda tab fills a Family Member's own Basket on oda.com from the shopping List, through their own Oda Link, in three steps: Oda Products, Pack Counts, then filling, which checks those Entries off. They order on oda.com.

## Stack

- **Frontend:** React + TypeScript, built with Vite, hosted as a static SPA on Firebase Hosting at `https://kraftigere.web.app/` (see `docs/adr/0002-firebase-hosting.md`). No router library: `src/places.ts` maps URLs to tabs and `src/navigation.ts` handles the history. No state manager (Firestore is the state).
- **Styling:** Tailwind v4, with its theme in `src/index.css` and shared components in `src/ui.tsx` (see `docs/adr/0007-tailwind-styling.md`). Inline styles only for values computed at runtime. No animations, no transitions, no icon library. How it looks is in [`DESIGN.md`](DESIGN.md).
- **Auth:** Firebase Auth with Google provider (Google SSO).
- **State:** Firestore, access gated by security rules on the Family's allowlist (see [Sharing](#sharing)).
- **Functions:** Cloud Functions (2nd gen, `europe-west1`) in `functions/` hold the Oda Link and talk to Oda's MCP server (ADR 0005), and call Gemini. Callables require App Check and an allowlisted sign-in. CI deploys them with Hosting and the rules from `main`; a new function is deployed by hand once first (ADR 0002). A budget-triggered kill switch removes billing (ADR 0005).
- **LLM:** Gemini on Vertex AI, called only by the `generate` callable, so only Family Members can use it. The prompts are built in the browser (`src/ai.ts`).

## Local development

Needs Node 24 and JDK 25 or later (for the Firebase emulators).

- `npm run dev` runs the app against the Auth, Firestore and Functions emulators with a seeded Family (sign in as alice@example.com). Gemini answers with fixed stubs. The Oda functions talk to the real oda.com and share the Family's Basket with production, through their own Oda client; the link is kept in the gitignored `.oda-link.json`.
- **Real Gemini locally:** put `GEMINI_PROJECT=kraftigere` in the gitignored `functions/.env.local` and run `gcloud auth application-default login` once. `npm run dev`'s `generate` then calls Gemini on Vertex AI in the real project, as your Google account, while Auth and Firestore stay on the emulators. e2e tests always use the stubs.
- **Worktrees:** Claude Code copies the gitignored files listed in `.worktreeinclude` (`functions/.env.local`, `.oda-link.json`) into each worktree it creates, so `npm run dev` there uses real Gemini and the Oda Link too.
- `npm run test:e2e`, `npm run test:rules` and `npm run test:unit` run the tests. e2e and rules run their own emulators (`firebase.test.json`) on other ports than `npm run dev`, so the dev server can keep running beside them. e2e runs on two workers, each with its own emulators and servers (`tests/e2e/stacks.mjs`); `E2E_STACKS=3 npm run test:e2e` runs three.

## Sharing

Access is limited to a hand-maintained allowlist of family Google accounts — no invite flow, no admin UI.

- A single Firestore doc at `/config/family` holds a `members` array of allowed email addresses.
- Firestore security rules gate every read and write on the list by checking `request.auth.token.email in get(/databases/$(database)/documents/config/family).data.members`.
- Adding or removing a family member is a one-field edit in the Firebase console.
- Anyone signed in with a non-allowlisted Google account sees a "not authorized" screen; they cannot read or write the list.
- The Oda functions check the same list before every call. The Oda Links (`/odaLinks/{email}`) and Kraft's registration with Oda (`/config/odaClient`) are closed to every client; only the functions read them.