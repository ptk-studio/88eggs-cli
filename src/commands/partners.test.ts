import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import {
  createPartnerProfile,
  listPartnerProfiles,
  listPartnerProfileTasks,
  listPartnerTasks,
  showPartner,
  showPartnerProfile,
} from "./partners.js";

const fetchResult = { sentinel: "apiFetch-result" } as unknown as ReturnType<typeof apiFetch>;

function respondWith(body: unknown): void {
  vi.mocked(handleApiResponse).mockResolvedValue(body as never);
}

let logSpy: MockInstance;
let errorSpy: MockInstance;
let originalExitCode: typeof process.exitCode;

function logged(): unknown[] {
  return logSpy.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(handleApiResponse).mockReset();
  vi.mocked(apiFetch).mockReturnValue(fetchResult);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  originalExitCode = process.exitCode;
});

afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  process.exitCode = originalExitCode;
});

describe("listPartnerProfiles", () => {
  it("fetches /partner-profiles and passes the fetch result to handleApiResponse", async () => {
    respondWith({ partner_profiles: [] });
    await listPartnerProfiles();
    expect(apiFetch).toHaveBeenCalledWith("/partner-profiles");
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
  });

  it("prints one line per owned profile", async () => {
    respondWith({
      partner_profiles: [
        { id: "pp1", name: "Acme", slug: "acme", status: "pending", description: null },
        { id: "pp2", name: "Beta Co", slug: "beta", status: "approved", description: "hi" },
      ],
    });
    await listPartnerProfiles();
    expect(logged()).toEqual([
      "pp1 -- Acme (acme) -- pending",
      "pp2 -- Beta Co (beta) -- approved",
    ]);
  });

  it("prints a friendly message when the user owns no profiles", async () => {
    respondWith({ partner_profiles: [] });
    await listPartnerProfiles();
    expect(logged()).toEqual(["You don't own any partner profiles."]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    respondWith(null);
    await listPartnerProfiles();
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showPartnerProfile", () => {
  it("fetches the profile by id and prints name, id and description", async () => {
    respondWith({
      id: "pp1",
      name: "Acme",
      slug: "acme",
      status: "pending",
      description: "We make things.",
    });
    await showPartnerProfile("pp1");
    expect(apiFetch).toHaveBeenCalledWith("/partner-profiles/pp1");
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Acme (acme) -- pending", "Id: pp1", "We make things."]);
  });

  it("omits the description line when description is null or empty", async () => {
    respondWith({ id: "pp1", name: "Acme", slug: "acme", status: "approved", description: null });
    await showPartnerProfile("pp1");
    expect(logged()).toEqual(["Acme (acme) -- approved", "Id: pp1"]);

    logSpy.mockClear();
    respondWith({ id: "pp1", name: "Acme", slug: "acme", status: "approved", description: "" });
    await showPartnerProfile("pp1");
    expect(logged()).toEqual(["Acme (acme) -- approved", "Id: pp1"]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    respondWith(null);
    await showPartnerProfile("pp1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("createPartnerProfile", () => {
  const complete = { name: "Acme", slug: "acme", email: "a@acme.test" };

  it.each([
    ["name", { slug: "acme", email: "a@acme.test" }],
    ["slug", { name: "Acme", email: "a@acme.test" }],
    ["email", { name: "Acme", slug: "acme" }],
    ["name (empty string)", { name: "", slug: "acme", email: "a@acme.test" }],
  ])("rejects missing %s without calling the API", async (_label, options) => {
    await createPartnerProfile(options);
    expect(errorSpy).toHaveBeenCalledWith("Error: --name, --slug, and --email are required.");
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
    expect(handleApiResponse).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("POSTs the profile fields as JSON and reports the created profile", async () => {
    respondWith({ id: "pp9", name: "Acme", slug: "acme", status: "pending", description: "desc" });
    await createPartnerProfile({ ...complete, description: "desc" });

    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = vi.mocked(apiFetch).mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/partner-profiles");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      name: "Acme",
      slug: "acme",
      email: "a@acme.test",
      description: "desc",
    });
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(['Created partner profile pp9 "Acme" (acme) -- pending.']);
    expect(process.exitCode).toBe(originalExitCode);
  });

  it("leaves description out of the JSON body when not provided", async () => {
    respondWith({ id: "pp9", name: "Acme", slug: "acme", status: "pending", description: null });
    await createPartnerProfile(complete);
    const [, init] = vi.mocked(apiFetch).mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual(complete);
  });

  it("prints nothing and does not set exitCode when handleApiResponse yields no body", async () => {
    respondWith(null);
    await createPartnerProfile(complete);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(originalExitCode);
  });
});

describe("listPartnerProfileTasks", () => {
  it("fetches the profile's tasks and prints one line per task", async () => {
    respondWith({
      tasks: [
        { slug: "ptk-studio/resize", name: "Resize", description: "Resize images" },
        { slug: "ptk-studio/crop", name: "Crop", description: "Crop images" },
      ],
    });
    await listPartnerProfileTasks("pp1");
    expect(apiFetch).toHaveBeenCalledWith("/partner-profiles/pp1/tasks");
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual([
      "ptk-studio/resize -- Resize -- Resize images",
      "ptk-studio/crop -- Crop -- Crop images",
    ]);
  });

  it("prints nothing for an empty task list", async () => {
    respondWith({ tasks: [] });
    await listPartnerProfileTasks("pp1");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    respondWith(null);
    await listPartnerProfileTasks("pp1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showPartner", () => {
  it("fetches the public partner page by slug and prints name and description", async () => {
    respondWith({ id: "pp1", name: "Acme", slug: "acme", status: "approved", description: "Public bio" });
    await showPartner("acme");
    expect(apiFetch).toHaveBeenCalledWith("/partners/acme");
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Acme (acme)", "Public bio"]);
  });

  it("does not print status, id, or a null description", async () => {
    respondWith({ id: "pp1", name: "Acme", slug: "acme", status: "approved", description: null });
    await showPartner("acme");
    expect(logged()).toEqual(["Acme (acme)"]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    respondWith(null);
    await showPartner("acme");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("listPartnerTasks", () => {
  it("fetches the partner's published tasks by slug and prints one line per task", async () => {
    respondWith({
      tasks: [{ slug: "ptk-studio/resize", name: "Resize", description: "Resize images" }],
    });
    await listPartnerTasks("acme");
    expect(apiFetch).toHaveBeenCalledWith("/partners/acme/tasks");
    expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["ptk-studio/resize -- Resize -- Resize images"]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    respondWith(null);
    await listPartnerTasks("acme");
    expect(logSpy).not.toHaveBeenCalled();
  });
});
