import { describe, expect, it } from "vitest";

import { createBotstackEnv } from "~/env";

const requiredEnv = {
  DATABASE_URL: "postgres://user:password@localhost:5432/botstack",
  REDIS_URL: "redis://localhost:6379",
  BETTER_AUTH_SECRET: "a-secret-of-at-least-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:3000",
  COMPOSIO_API_KEY: "composio-key",
  AI_GATEWAY_API_KEY: "gateway-key",
};

describe("createBotstackEnv", () => {
  it("accepts a plain model name for an OpenAI-compatible endpoint", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({
        ...withoutKey,
        AI_BASE_URL: "http://localhost:11434/v1",
        AI_API_KEY: "local-key",
        BOTSTACK_DEFAULT_MODEL: "llama3",
      }).BOTSTACK_DEFAULT_MODEL,
    ).toBe("llama3");
  });

  it("rejects a model id with characters no server accepts", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        BOTSTACK_DEFAULT_MODEL: "claude opus",
      }),
    ).toThrowError(
      /BOTSTACK_DEFAULT_MODEL must be a model id.*anthropic\/claude-opus-5\.5/s,
    );
  });

  it("rejects a database url that is not Postgres", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        DATABASE_URL: "mysql://localhost/db",
      }),
    ).toThrowError(/DATABASE_URL must be a Postgres URL/);
  });

  it("rejects an https Redis URL, which is Upstash's REST endpoint", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        REDIS_URL: "https://example.upstash.io",
      }),
    ).toThrowError(/REDIS_URL must be a redis:\/\/ or rediss:\/\/ URL/);
  });

  it("accepts a rediss URL", () => {
    expect(
      createBotstackEnv({
        ...requiredEnv,
        REDIS_URL: "rediss://default:pw@host:6379",
      }).REDIS_URL,
    ).toBe("rediss://default:pw@host:6379");
  });

  it("defaults the model", () => {
    expect(createBotstackEnv(requiredEnv).BOTSTACK_DEFAULT_MODEL).toBe(
      "anthropic/claude-opus-5.5",
    );
  });
});

describe("createBotstackEnv in the browser", () => {
  it("loads without the server variables, which the browser never has", () => {
    expect(
      createBotstackEnv({ NODE_ENV: "production" }, { isServer: false })
        .NODE_ENV,
    ).toBe("production");
  });
});

describe("createBotstackEnv for the tRPC client's base URL", () => {
  it("defaults the port to 3000", () => {
    expect(createBotstackEnv(requiredEnv).PORT).toBe(3000);
  });

  it("rejects a port that is not a number", () => {
    expect(() =>
      createBotstackEnv({ ...requiredEnv, PORT: "http" }),
    ).toThrowError(/PORT must be a port number/);
  });

  it("exposes the app origin from BETTER_AUTH_URL", () => {
    expect(createBotstackEnv(requiredEnv).BETTER_AUTH_URL).toBe(
      "http://localhost:3000",
    );
  });
});

describe("createBotstackEnv during next build", () => {
  it("refuses SKIP_ENV_VALIDATION, so a deploy never skips validation", () => {
    expect(() =>
      createBotstackEnv(
        {},
        { skipValidation: true, nextPhase: "phase-production-build" },
      ),
    ).toThrowError(/SKIP_ENV_VALIDATION is set during next build\. Unset it/);
  });

  it("allows SKIP_ENV_VALIDATION outside a production build", () => {
    expect(() => createBotstackEnv({}, { skipValidation: true })).not.toThrow();
  });

  it("validates normally during a production build", () => {
    expect(
      createBotstackEnv(requiredEnv, { nextPhase: "phase-production-build" })
        .DATABASE_URL,
    ).toBe(requiredEnv.DATABASE_URL);
  });
});

describe("createBotstackEnv for model calls", () => {
  it("accepts the AI Gateway key alone", () => {
    expect(createBotstackEnv(requiredEnv).AI_GATEWAY_API_KEY).toBe(
      "gateway-key",
    );
  });

  it("accepts AI_BASE_URL alone, for keyless local servers like Ollama", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({
        ...withoutKey,
        AI_BASE_URL: "http://localhost:11434/v1",
      }),
    ).toMatchObject({
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_API_KEY: undefined,
    });
  });

  it("accepts an empty AI_API_KEY next to AI_BASE_URL", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({
        ...withoutKey,
        AI_BASE_URL: "http://localhost:11434/v1",
        AI_API_KEY: "",
      }).AI_API_KEY,
    ).toBeUndefined();
  });

  it("accepts a model endpoint with a key instead of the AI Gateway key", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(
      createBotstackEnv({
        ...withoutKey,
        AI_BASE_URL: "https://api.example.com/v1",
        AI_API_KEY: "model-key",
      }).AI_BASE_URL,
    ).toBe("https://api.example.com/v1");
  });

  it("rejects an AI_BASE_URL that is not a URL", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(() =>
      createBotstackEnv({
        ...withoutKey,
        AI_BASE_URL: "api.example.com/v1",
        AI_API_KEY: "model-key",
      }),
    ).toThrowError(
      /AI_BASE_URL must be the base URL of an OpenAI-compatible endpoint/,
    );
  });

  it("requires the AI Gateway key or a model endpoint", () => {
    const { AI_GATEWAY_API_KEY: _key, ...withoutKey } = requiredEnv;
    expect(() => createBotstackEnv(withoutKey)).toThrowError(
      /Model calls need either AI_GATEWAY_API_KEY.*or AI_BASE_URL/s,
    );
  });
});

describe("createBotstackEnv for optional integrations", () => {
  it("loads without n8n, and accepts its URL and auth header", () => {
    expect(createBotstackEnv(requiredEnv).N8N_MCP_URL).toBeUndefined();
    expect(
      createBotstackEnv({
        ...requiredEnv,
        N8N_MCP_URL: "http://n8n:5678/mcp/botstack",
        N8N_MCP_AUTH_HEADER: "x-n8n-auth: secret",
      }),
    ).toMatchObject({
      N8N_MCP_URL: "http://n8n:5678/mcp/botstack",
      N8N_MCP_AUTH_HEADER: "x-n8n-auth: secret",
    });
  });

  it('rejects an n8n auth header that is not "Name: value"', () => {
    expect(() =>
      createBotstackEnv({ ...requiredEnv, N8N_MCP_AUTH_HEADER: "secret" }),
    ).toThrowError(/N8N_MCP_AUTH_HEADER must be a header and value/);
  });

  it("rejects an n8n auth header with a newline", () => {
    expect(() =>
      createBotstackEnv({
        ...requiredEnv,
        N8N_MCP_AUTH_HEADER: "x-n8n-auth: secret\r\nX-Evil: 1",
      }),
    ).toThrowError(/N8N_MCP_AUTH_HEADER must be a header and value/);
  });

  it("loads without a Composio key", () => {
    const { COMPOSIO_API_KEY: _key, ...withoutComposio } = requiredEnv;
    expect(createBotstackEnv(withoutComposio).COMPOSIO_API_KEY).toBeUndefined();
  });
});
