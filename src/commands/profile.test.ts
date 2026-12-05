import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { apiFetch, handleApiResponse } from "../lib/api.js";
import { showProfile, updateProfile } from "./profile.js";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandle = vi.mocked(handleApiResponse);

// Opaque value standing in for whatever apiFetch returns; we only check it is
// forwarded unchanged to handleApiResponse.
const fetchResult = { __sentinel: "apiFetch-result" };

const profile = {
  id: "u_123",
  email: "ada@example.com",
  full_name: "Ada Lovelace",
  description: "First programmer",
};

let logSpy: MockInstance<typeof console.log>;
let errorSpy: MockInstance<typeof console.error>;
let originalExitCode: typeof process.exitCode;

beforeEach(() => {
  mockedApiFetch.mockReset();
  mockedHandle.mockReset();
  mockedApiFetch.mockReturnValue(fetchResult as never);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  originalExitCode = process.exitCode;
  process.exitCode = undefined;
});

afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  process.exitCode = originalExitCode;
});

function loggedLines(): string[] {
  return logSpy.mock.calls.map((args) => args.join(" "));
}

function sentBody(): unknown {
  const init = mockedApiFetch.mock.calls[0]?.[1] as { body?: string } | undefined;
  return JSON.parse(init?.body ?? "null");
}

describe("showProfile", () => {
  it("fetches /profile and passes the fetch result to handleApiResponse", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await showProfile();

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith("/profile");
    expect(mockedHandle).toHaveBeenCalledTimes(1);
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
  });

  it("prints name, email, id and description", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await showProfile();

    expect(loggedLines()).toEqual([
      "Ada Lovelace <ada@example.com>",
      "Id: u_123",
      "Description: First programmer",
    ]);
  });

  it("falls back to '(no name)' and omits the description line when absent", async () => {
    mockedHandle.mockResolvedValue({ ...profile, full_name: null, description: null } as never);

    await showProfile();

    expect(loggedLines()).toEqual(["(no name) <ada@example.com>", "Id: u_123"]);
  });

  it("omits the description line when description is an empty string", async () => {
    mockedHandle.mockResolvedValue({ ...profile, description: "" } as never);

    await showProfile();

    expect(loggedLines()).toEqual(["Ada Lovelace <ada@example.com>", "Id: u_123"]);
  });

  it("prints nothing when handleApiResponse yields no profile", async () => {
    mockedHandle.mockResolvedValue(null as never);
    await showProfile();

    mockedHandle.mockResolvedValue(undefined as never);
    await showProfile();

    expect(logSpy).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });
});

describe("updateProfile", () => {
  it("errors and sets exitCode 1 without calling the API when nothing is given", async () => {
    await updateProfile({});

    expect(errorSpy).toHaveBeenCalledWith(
      "Error: nothing to update -- pass --name and/or --description.",
    );
    expect(process.exitCode).toBe(1);
    expect(mockedApiFetch).not.toHaveBeenCalled();
    expect(mockedHandle).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("treats explicitly undefined options as nothing to update", async () => {
    await updateProfile({ name: undefined, description: undefined });

    expect(process.exitCode).toBe(1);
    expect(mockedApiFetch).not.toHaveBeenCalled();
  });

  it("PATCHes full_name when only name is given", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await updateProfile({ name: "Ada Lovelace" });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith("/profile", {
      method: "PATCH",
      body: expect.any(String),
    });
    expect(sentBody()).toEqual({ full_name: "Ada Lovelace" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
  });

  it("PATCHes description when only description is given", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await updateProfile({ description: "Mathematician" });

    expect(sentBody()).toEqual({ description: "Mathematician" });
  });

  it("PATCHes both fields when both are given", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await updateProfile({ name: "Ada", description: "Mathematician" });

    expect(sentBody()).toEqual({ full_name: "Ada", description: "Mathematician" });
  });

  it("sends empty strings rather than treating them as missing", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await updateProfile({ name: "", description: "" });

    expect(sentBody()).toEqual({ full_name: "", description: "" });
    expect(errorSpy).not.toHaveBeenCalled();
    expect(process.exitCode).toBeUndefined();
  });

  it("prints a confirmation with the returned profile", async () => {
    mockedHandle.mockResolvedValue(profile as never);

    await updateProfile({ name: "Ada Lovelace" });

    expect(loggedLines()).toEqual(["Updated profile: Ada Lovelace <ada@example.com>."]);
    expect(process.exitCode).toBeUndefined();
  });

  it("uses '(no name)' in the confirmation when full_name is null", async () => {
    mockedHandle.mockResolvedValue({ ...profile, full_name: null } as never);

    await updateProfile({ description: "x" });

    expect(loggedLines()).toEqual(["Updated profile: (no name) <ada@example.com>."]);
  });

  it("prints nothing when handleApiResponse yields no profile", async () => {
    mockedHandle.mockResolvedValue(null as never);

    await updateProfile({ name: "Ada" });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
