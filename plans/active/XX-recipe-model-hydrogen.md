# Recipes on Gemini 4 Hydrogen

**Status:** ready-for-human · enhancement

Recipes written or edited by `gemini-3.5-flash-lite` are weak. Making and editing a Recipe moves to `gemini-4-hydrogen` on Vertex AI. Planning dishes, matching Wares and reading pack sizes stay on Flash-Lite, which is fast and cheap enough for them.

## Scope

The `generate` callable takes an optional `task` (`'default'` or `'recipe'`) and picks the model from a fixed map, so the client names a task but never a model. `makeRecipe` sends `'recipe'`. The usage log also gains prompt tokens, so the cost of the two models can be compared.

## Out of scope

- Rewriting the Recipe prompt or schema. Judge the model first.
- Moving the other tasks to Hydrogen.
- A higher thinking level. Hydrogen defaults to HIGH; this keeps MEDIUM and the 12,000-token cap, and raises them only if Recipes are still weak or get cut off.

## Steps

- [x] **Model per task.** `MODELS` in `functions/src/index.ts`; `task` in `src/ai.ts`, `'recipe'` from `makeRecipe`.
- [x] **Try it with real Gemini on the dev server**: `GEMINI_PROJECT=kraftigere` in `functions/.env.local`, then make and edit a few Recipes and compare. The function log shows the model, time and tokens. *(user)*
- [x] **Checks**: `npx tsc -b`, `npm run lint`, `npm run test:unit`, functions build, and the Middag e2e specs (recipe, menu, outdated, favourites, confirm, week; stubs, so they check the plumbing, not Hydrogen).
- [x] **Commit: recipes on gemini-4-hydrogen.** *(manual)* — changes what Gemini is called with, and the cost.
- [ ] **Move plan to `plans/done/`.** `git mv plans/active/XX-recipe-model-hydrogen.md plans/done/XX-recipe-model-hydrogen.md`.
- [ ] **Commit: complete recipe-model-hydrogen milestone.** *(auto)*
- [ ] **Number the plan** when it merges into `main`: `git mv` it to the next number across `plans/active/` and `plans/done/` there, and update links to it. Skip if already numbered.

## Done when

- A Recipe made or edited in production is logged as `gemini-4-hydrogen`; week planning still logs `gemini-3.5-flash-lite`.
- The family finds the Recipes better.

## Notes

- 2026-12-09: Model ID `gemini-4-hydrogen` per the Vertex model card; served from `global`; thinking LOW/MEDIUM/HIGH (default)/XHIGH, MINIMAL and `thinking_budget` give 400; structured output supported; temperature/topP/topK are ignored or 400 when out of range (not used here). AI Studio price $1.50 / $7.50 per 1M input / output tokens, thinking billed as output; the Vertex pricing page couldn't be read. A Recipe is at most 12,000 output tokens, about $0.09, so a week of Recipes is well under the $10 Gemini spend cap.
- 2026-12-09: Tried on the dev server with real Gemini; the Recipes look good. Nine Hydrogen Recipes at MEDIUM: 22–37 s each, 1,100 prompt, 2,000–4,300 thinking and 650–1,800 answer tokens, about 3 cents each; none near the cap. A week's Recipes run at once and take 35–40 s, as parallel calls slow each other. If the wait bothers, try LOW thinking for Recipes.
