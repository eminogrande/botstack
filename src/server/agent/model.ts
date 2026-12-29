import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway, type LanguageModel } from "ai";
import { env } from "~/env";

/**
 * The model id for an OpenAI-compatible endpoint is used as it is: those servers take the model name
 * the endpoint knows ("llama3", "meta-llama/llama-3.1-8b"), so nothing is stripped. A plain name is
 * the right value for local servers like Ollama, vLLM and LM Studio.
 */

/** The model calls go to: an OpenAI-compatible endpoint when AI_BASE_URL is set, otherwise Vercel AI Gateway. */
export const resolveModel = (): LanguageModel => {
  if (env.AI_BASE_URL) {
    const provider = createOpenAICompatible({
      baseURL: env.AI_BASE_URL,
      // Local servers (Ollama, vLLM, LM Studio) ignore the key, so an empty string is enough there.
      apiKey: env.AI_API_KEY ?? "",
      name: "custom",
    });
    return provider(env.BOTSTACK_DEFAULT_MODEL);
  }
  return createGateway(
    env.AI_GATEWAY_API_KEY ? { apiKey: env.AI_GATEWAY_API_KEY } : {},
  )(env.BOTSTACK_DEFAULT_MODEL);
};
