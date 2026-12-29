# cli: the setup wizard must still collect a Composio key

**Wave 2 (follow-up to #11) · Files you own:** `cli/src/steps/env/**`

## Problem

Issue #11 made `COMPOSIO_API_KEY` optional in `src/env.js` so the app can boot without a Composio account.
The CLI wizard derives the variables the app needs by parsing `src/env.js`, so its test now fails:

```
cli/src/steps/env/project-env.test.ts
  expect(Object.keys(env).filter((key) => !required.includes(key)).sort()).toEqual(["BOTSTACK_DEFAULT_MODEL"]);
```

`COMPOSIO_API_KEY` is no longer in `required` (it is optional app-side) while the wizard still writes it.

## Steps

1. The wizard keeps collecting a Composio key — tools need it — so the CLI's own notion of "variables it must
   write" must still include `COMPOSIO_API_KEY`, even though the app treats it as optional. Put that in the CLI
   code (a list of variables the wizard always asks for), not only in the test.
2. Do not weaken the app's env validation: `src/env.js` stays as issue #11 left it.
3. Keep the wizard's behaviour: it still writes `COMPOSIO_API_KEY` into the project's env.

## Check

```
pnpm vitest run cli && pnpm exec tsc --noEmit && echo OK
```
