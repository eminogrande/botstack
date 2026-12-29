# model: any OpenAI-compatible endpoint, AI Gateway optional

**Wave 2 (needs #11) · Files you own:** `src/server/agent/model.ts`, `src/server/agent/agent-deps.ts` (+ a test next to them)

## Goal

Model calls work with no Vercel AI Gateway account: point at Ollama, vLLM, LM Studio, OpenRouter or any OpenAI-compatible URL.

## Steps

1. New `src/server/agent/model.ts` exporting `resolveModel(): LanguageModel`:
   - `env.AI_BASE_URL` set → `createOpenAICompatible({ baseURL: env.AI_BASE_URL, apiKey: env.AI_API_KEY, name: "custom" })(env.BOTSTACK_DEFAULT_MODEL)`
   - otherwise → today's `createGateway(env.AI_GATEWAY_API_KEY ? { apiKey: env.AI_GATEWAY_API_KEY } : {})(env.BOTSTACK_DEFAULT_MODEL)`
2. `agent-deps.ts`: replace the inline gateway with `resolveModel()`. Nothing else changes.
3. Test both branches (mock `ai`).
4. If `createOpenAICompatible` is not in `ai@7.1.5`, add `@ai-sdk/openai-compatible` and say so in the PR.

## Check

```
pnpm vitest run src/server/agent && pnpm typecheck
```
