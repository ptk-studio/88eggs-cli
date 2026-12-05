import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCredentials, loadCredentials } from "../lib/credentials.js";
import { logout } from "./logout.js";

vi.mock("../lib/credentials.js", () => ({
  loadCredentials: vi.fn(),
  clearCredentials: vi.fn(),
}));

vi.mock("../lib/constants.js", () => ({
  BACKEND_API_URL: "https://api.test",
}));

const mockedLoad = vi.mocked(loadCredentials);
const mockedClear = vi.mocked(clearCredentials);

describe("logout", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetAllMocks();
    mockedClear.mockResolvedValue(undefined);
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("clears local state and reports not signed in when there are no credentials", async () => {
    mockedLoad.mockResolvedValue(null as never);

    await logout();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Not signed in.");
  });

  it("revokes the session on the API with the bearer token, then clears credentials", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123", email: "me@example.com" } as never);

    await logout();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("https://api.test/auth/sign-out", {
      method: "POST",
      headers: { Authorization: "Bearer tok-123" },
    });
    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Signed out (was me@example.com).");
  });

  it("omits the email from the message when credentials have none", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123" } as never);

    await logout();

    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Signed out.");
  });

  it("omits the email from the message when it is an empty string", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123", email: "" } as never);

    await logout();

    expect(logSpy).toHaveBeenCalledWith("Signed out.");
  });

  it("still clears credentials and signs out when the API cannot be reached", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123", email: "me@example.com" } as never);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    await expect(logout()).resolves.toBeUndefined();

    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Signed out (was me@example.com).");
  });

  it("still clears credentials when the API responds with an error status", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123" } as never);
    fetchMock.mockResolvedValue(new Response("nope", { status: 401 }));

    await logout();

    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Signed out.");
  });

  it("waits for the revoke request to settle before clearing local credentials", async () => {
    mockedLoad.mockResolvedValue({ token: "tok-123" } as never);
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    const pending = logout();
    await new Promise((r) => setTimeout(r, 0));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockedClear).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();

    resolveFetch(new Response(null, { status: 200 }));
    await pending;

    expect(mockedClear).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith("Signed out.");
  });
});
