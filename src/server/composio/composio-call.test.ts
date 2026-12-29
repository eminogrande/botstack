import { afterEach, describe, expect, it, vi } from "vitest";
import { log } from "~/server/clients/log";
import { composioCall } from "~/server/composio/composio-call";
import {
  AccountNotFoundError,
  ComposioNotConfiguredError,
  ComposioUnavailableError,
} from "~/server/composio/errors";

const state = vi.hoisted(() => {
  const s: { COMPOSIO_API_KEY: string | undefined } = {
    COMPOSIO_API_KEY: undefined,
  };
  return s;
});

vi.mock("~/env", () => ({ env: state }));

describe("composioCall", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    state.COMPOSIO_API_KEY = undefined;
  });

  it("turns a thrown error into ComposioUnavailableError", async () => {
    state.COMPOSIO_API_KEY = "key";
    vi.spyOn(log, "warn").mockImplementation(() => undefined);
    await expect(
      composioCall("connectedAccounts.list", async () => {
        throw new Error("boom");
      }),
    ).rejects.toBeInstanceOf(ComposioUnavailableError);
  });

  it("says the app is not configured when there is no Composio key", async () => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    await expect(
      composioCall("toolkits.list", async () => {
        throw new Error("no key");
      }),
    ).rejects.toBeInstanceOf(ComposioNotConfiguredError);
    // Nothing is worth logging when there is no Composio to reach.
    expect(warn).not.toHaveBeenCalled();
  });

  it("lets a BotstackError through", async () => {
    await expect(
      composioCall("connectedAccounts.delete", async () => {
        throw new AccountNotFoundError();
      }),
    ).rejects.toBeInstanceOf(AccountNotFoundError);
  });

  it("logs only the operation and error name", async () => {
    state.COMPOSIO_API_KEY = "key";
    const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
    await expect(
      composioCall("toolkits.list", async () => {
        throw new TypeError("secret https://connect.example/link");
      }),
    ).rejects.toBeInstanceOf(ComposioUnavailableError);
    expect(warn).toHaveBeenCalledWith("Composio call failed", {
      operation: "toolkits.list",
      errorName: "TypeError",
    });
  });

  it("returns the call's result", async () => {
    await expect(composioCall("x", async () => 7)).resolves.toBe(7);
  });
});
