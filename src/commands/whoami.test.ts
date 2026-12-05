import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/credentials.js", () => ({
  loadCredentials: vi.fn(),
}));

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { loadCredentials } from "../lib/credentials.js";
import { apiFetch, handleApiResponse } from "../lib/api.js";
import { whoami } from "./whoami.js";

const mockedLoadCredentials = vi.mocked(loadCredentials);
const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandleApiResponse = vi.mocked(handleApiResponse);

describe("whoami", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let originalExitCode: typeof process.exitCode;

  beforeEach(() => {
    vi.resetAllMocks();
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    process.exitCode = originalExitCode;
  });

  describe("when no credentials are stored", () => {
    it("reports not signed in and sets a failing exit code", async () => {
      mockedLoadCredentials.mockResolvedValue(null as never);

      await whoami();

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith("Not signed in. Run `88eggs login`.");
      expect(process.exitCode).toBe(1);
    });

    it("does not call the API", async () => {
      mockedLoadCredentials.mockResolvedValue(undefined as never);

      await whoami();

      expect(mockedApiFetch).not.toHaveBeenCalled();
      expect(mockedHandleApiResponse).not.toHaveBeenCalled();
    });
  });

  describe("when credentials are stored", () => {
    beforeEach(() => {
      mockedLoadCredentials.mockResolvedValue({ token: "t" } as never);
    });

    it("asks the API for /profile and passes the fetch result to handleApiResponse", async () => {
      const pending = { sentinel: "fetch-result" };
      mockedApiFetch.mockReturnValue(pending as never);
      mockedHandleApiResponse.mockResolvedValue({ email: "a@b.c" } as never);

      await whoami();

      expect(mockedApiFetch).toHaveBeenCalledTimes(1);
      expect(mockedApiFetch).toHaveBeenCalledWith("/profile");
      expect(mockedHandleApiResponse).toHaveBeenCalledTimes(1);
      expect(mockedHandleApiResponse).toHaveBeenCalledWith(pending);
    });

    it("prints the email when the profile has one, preferring it over username", async () => {
      mockedHandleApiResponse.mockResolvedValue({
        email: "egg@example.com",
        username: "egg",
      } as never);

      await whoami();

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith("egg@example.com");
      expect(process.exitCode).toBeUndefined();
    });

    it("falls back to the username when there is no email", async () => {
      mockedHandleApiResponse.mockResolvedValue({ username: "egg" } as never);

      await whoami();

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith("egg");
    });

    it("prints 'signed in' when the profile has neither email nor username", async () => {
      mockedHandleApiResponse.mockResolvedValue({} as never);

      await whoami();

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith("signed in");
    });

    it("prints nothing and leaves the exit code alone when handleApiResponse yields no profile", async () => {
      mockedHandleApiResponse.mockResolvedValue(null as never);

      await whoami();

      expect(logSpy).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });

    it("propagates errors thrown while handling the API response", async () => {
      mockedHandleApiResponse.mockRejectedValue(new Error("boom"));

      await expect(whoami()).rejects.toThrow("boom");
      expect(logSpy).not.toHaveBeenCalled();
    });
  });
});
