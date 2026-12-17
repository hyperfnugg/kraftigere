# Project conventions

## Plans

Multi-step work lives in `plans/active/XX-<kebab-name>.md`. A plan is numbered only when it merges into `main`: rename it with `git mv` to the next two-digit number across `plans/active/` and `plans/done/` on `main` (e.g. `XX-foo.md` becomes `33-foo.md`), and update links to it, such as in `ROADMAP.md`. Until then it stays `XX`, so plans written in parallel branches don't take the same number. Each plan has scope, out-of-scope, steps, ownership, and a done-when. Start new plans by copying `plans/TEMPLATE.md`.

- **Read the plan at the start of a session** and do not preload plans you aren't working on.
- **Steps are checkboxes** (`- [ ]` / `- [x]`). Tick each step off as it lands. Steps must use `- [ ]` bullet form, not numbered lists (GitHub only renders checkboxes on bullets).
- **Plans are living documents.** Add, remove, rewrite, or resplit steps as understanding changes — the plan reflects current reality, not original intent. Don't preserve obsolete steps just because they were written down.
- **Rapid feedback before tests.** For user-visible work, the plan has a `*(user)*` step "Try it on the dev server" before the step that writes and runs the tests. Claude starts `npm run dev`, says what to look at, and iterates on feedback there. If a dev server is already running for another task (its ports are taken), stop and wait for the user to finish with it, or ask them for a second instance on other ports; don't reuse or kill it. Tests come once it feels right, since a full run takes minutes. When the step is done, Claude stops the dev server it started. During feedback, run `npx tsc -b`, `npm run lint` and `npm run test:unit` on each change, and `npm run test:rules` or a single e2e spec (`npx playwright test tests/e2e/<spec>.ts`) when they're relevant. In AFK mode (the user says they're away), skip that step, note it in the plan, and go straight to the tests.
- **Commits are per-step or per-coherent-chunk**, not one commit per plan. A plan will typically span several commits.
- **When the plan is complete**, `git mv plans/active/<name>.md plans/done/<name>.md` in its own commit (or bundled with the final step if small).
- One plan per milestone. Don't accumulate tiny TODOs here — those belong in conversation or a commit.
- Ideas live in `ROADMAP.md`, one line each. An idea becomes a plan when work on it starts.
- Don't duplicate plan content in `README.md` or this file.

## Commits

- Frequent, fine-grained commits. Roughly 1–2 prompts or one coherent chunk per commit. Never bundle many changes into one large commit.
- **Commit points are explicit in plans.** Each plan interleaves commit steps with work steps as checkboxes.
- Each commit step is tagged `*(auto)*` or `*(manual)*`:
  - `*(auto)*` — commit without asking once the preceding work steps land.
  - `*(manual)*` — pause and wait for an explicit "commit" before committing.
- Default to `*(auto)*` for low-risk routine changes; use `*(manual)*` for anything touching CI, auth, security rules, or user-visible behavior that wants review first.
- Step ownership (`*(user)*`, `*(auto)*`, `*(manual)*`) goes as an inline tag at the end of each step.

## Merging

No pull requests unless the user asks for one. Claude merges branches into `main` itself. The user gets a look before a push, and reviews commits in IntelliJ.

- **Ask once per push, not per commit.** Before pushing to `main`, give a short summary of what the session did (the commits, what changed, what was checked) and ask "should I push?". The user may dig into details first. An OK covers that one push. Committing on the branch never waits for this.
- **Planned commits go in without asking:** commits from `*(auto)*` plan steps, and plan bookkeeping (moving a plan to `plans/done/`, numbering it). If any commit on the branch is something else, ask for the whole branch.

- `git fetch` and rebase the branch on `origin/main` (Dependabot merges there often). Number any plan the branch finishes (see Plans) and commit that.
- If the branch changes code, run `npx tsc -b`, `npm run lint`, `npm run test:unit`, `npm run test:rules` and the full e2e. All must pass; the PR check won't run on a direct push. Docs-only branches skip this.
- `git push origin HEAD:main`, fast-forward only, never force. This deploys to production.
- **Clean up right after the push:** stop any dev server the session started, delete the branch on the remote, then `git pull --ff-only` in the user's checkout of `main` so the commits count as merged there, then leave and remove the session's worktree (which deletes the local branch). If their checkout isn't on `main` or can't fast-forward, keep the worktree and say so. Nothing merged should outlive the session.
- **End every session on one of two lines,** so the user knows at a glance whether to come back:
  - `Nothing left for you: <what landed on main>, cleaned up.` Only once the work is pushed and nothing is left behind: no worktree, branch or dev server.
  - `Waiting on you: <the one thing needed>.` Then what is still up: the branch, its unpushed commits, the worktree, any dev server.
  Never pair a done-sounding summary with an open question; if anything waits on the user, it's the second line.
- Leftovers from older sessions: `npm run tidy` (`scripts/tidy.sh`; `-n` for a dry run) removes worktrees and branches whose commits are all on `main`, and lists the rest and anything on the dev ports. It kills nothing.
- Stop and ask instead if the rebase conflicts, a check fails, or the branch is mid-plan with a `*(user)*` or `*(manual)*` step still open.

## Style

- How the app looks and what its parts are called: `DESIGN.md`. Follow it, and update it when a new recurring part or rule appears.
- Tailwind v4 classes in components; see `docs/adr/0007-tailwind-styling.md`. Colours, sizes and spacing come from the `@theme` in `src/index.css`, and only its named colours exist. Patterns repeated across files go in `src/ui.tsx` as components, not `@apply`. Inline `style={{}}` only for values computed at runtime. Preflight is on, with what the app needs back in the base layer of `src/index.css`. No animations, no transitions, no icon library.
- React + TypeScript + Vite frontend; Firebase (Auth, Firestore, Cloud Functions; Gemini on Vertex AI) backend. Full stack in `README.md`.
- Keep new code minimal — this is a POC. Don't add abstractions for hypothetical future needs.

## Agent skills

### Issue tracker

Issues, specs and tickets are plan files in `plans/` — no external tracker. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five roles, recorded as a `**Status:**` line in each plan. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context (`CONTEXT.md` + `docs/adr/` at root). See `docs/agents/domain.md`.
