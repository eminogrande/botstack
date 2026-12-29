import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const env: Record<string, string | undefined> = {};
  return { env, createOpenAICompatible: vi.fn(), createGateway: vi.fn() };
});

vi.mock("~/env", () => ({ env: mocks.env }));
vi.mock("@ai-sdk/openai-compatible", () => ({
  createOpenAICompatible: mocks.createOpenAICompatible,
}));
vi.mock("ai", () => ({ createGateway: mocks.createGateway }));

import { resolveModel } from "./model";

const chatModel = { modelId: "model" };
const provider = vi.fn(() => chatModel);

describe("resolveModel", () => {
  beforeEach(() => {
    for (const key of Object.keys(mocks.env)) delete mocks.env[key];
    mocks.createOpenAICompatible.mockReset();
    mocks.createGateway.mockReset();
    provider.mockClear();
    mocks.createOpenAICompatible.mockReturnValue(provider);
    mocks.createGateway.mockReturnValue(provider);
  });

  it("uses an OpenAI-compatible endpoint and passes the model id as it is", () => {
    Object.assign(mocks.env, {
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_API_KEY: "local-key",
      BOTSTACK_DEFAULT_MODEL: "llama3",
    });

    expect(resolveModel()).toBe(chatModel);
    expect(mocks.createOpenAICompatible).toHaveBeenCalledWith({
      baseURL: "http://localhost:11434/v1",
      apiKey: "local-key",
      name: "custom",
    });
    expect(provider).toHaveBeenCalledWith("llama3");
    expect(mocks.createGateway).not.toHaveBeenCalled();
  });

  it("keeps a provider-prefixed model id whole, as OpenRouter-style endpoints expect", () => {
    Object.assign(mocks.env, {
      AI_BASE_URL: "https://openrouter.ai/api/v1",
      AI_API_KEY: "router-key",
      BOTSTACK_DEFAULT_MODEL: "meta-llama/llama-3.1-8b",
    });

    resolveModel();
    expect(provider).toHaveBeenCalledWith("meta-llama/llama-3.1-8b");
  });

  it("keeps a plain model name as is and sends an empty key to a local endpoint", () => {
    Object.assign(mocks.env, {
      AI_BASE_URL: "http://localhost:11434/v1",
      BOTSTACK_DEFAULT_MODEL: "llama3",
    });

    resolveModel();
    expect(mocks.createOpenAICompatible).toHaveBeenCalledWith({
      baseURL: "http://localhost:11434/v1",
      apiKey: "",
      name: "custom",
    });
    expect(provider).toHaveBeenCalledWith("llama3");
  });

  it("falls back to AI Gateway with the provider-prefixed model id", () => {
    Object.assign(mocks.env, {
      AI_GATEWAY_API_KEY: "gateway-key",
      BOTSTACK_DEFAULT_MODEL: "anthropic/claude-opus-5.5",
    });

    expect(resolveModel()).toBe(chatModel);
    expect(mocks.createGateway).toHaveBeenCalledWith({ apiKey: "gateway-key" });
    expect(provider).toHaveBeenCalledWith("anthropic/claude-opus-5.5");
    expect(mocks.createOpenAICompatible).not.toHaveBeenCalled();
  });
});
