# env: drop Vercel vars + vercel.json, make Composio key optional, add model endpoint vars

**Wave 1 · Files you own:** `src/env.js`, `src/env.test.ts`, `.env.example`, `src/trpc/react.tsx`, `vercel.json` (delete)

## Goal

The app must boot with no Vercel env, no Composio key, and no AI Gateway key.

## Steps

1. `src/env.js`: remove `VERCEL`, `VERCEL_OIDC_TOKEN`, `VERCEL_URL` (schema + both mapping blocks + the "required unless on Vercel" refinement).
2. `src/env.js`: make `COMPOSIO_API_KEY` optional (drop `.min(1)`).
3. `src/env.js`: add optional `AI_BASE_URL` (url) and `AI_API_KEY` (string) for an OpenAI-compatible model endpoint; keep `AI_GATEWAY_API_KEY` optional.
4. `src/trpc/react.tsx`: remove the `env.VERCEL_URL` branch; use `BETTER_AUTH_URL`.
5. `.env.example`: document `AI_BASE_URL` / `AI_API_KEY`, mark `COMPOSIO_API_KEY` and `AI_GATEWAY_API_KEY` optional.
6. Delete `vercel.json`.
7. Update `src/env.test.ts` (it asserts Vercel behaviour today).

## Check

```
pnpm vitest run src/env.test.ts && grep -rn "VERCEL" src ; test ! -f vercel.json
```
