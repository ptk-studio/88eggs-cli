import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { apiFetch, handleApiResponse } from "../lib/api.js";
import {
  createProject,
  deleteProject,
  listProjects,
  showProject,
  updateProject,
} from "./projects.js";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandle = vi.mocked(handleApiResponse);

const fakeResponse = { tag: "fake-response" };

function makeProject(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    name: "Alpha",
    description: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-02-01T00:00:00Z",
    owner_id: "u1",
    team_id: null,
    owner: { id: "u1", full_name: "Ada Lovelace" },
    team: null,
    ...overrides,
  };
}

function respondWith(value: unknown) {
  mockedHandle.mockResolvedValue(value as never);
}

let logSpy: MockInstance<typeof console.log>;
let errorSpy: MockInstance<typeof console.error>;
let originalExitCode: typeof process.exitCode;

function loggedLines(): unknown[] {
  return logSpy.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockedApiFetch.mockReturnValue(fakeResponse as never);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  originalExitCode = process.exitCode;
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = originalExitCode;
});

describe("listProjects", () => {
  it.each([
    [undefined, "/projects"],
    ["all" as const, "/projects"],
    ["mine" as const, "/projects?scope=mine"],
    ["shared" as const, "/projects?scope=shared"],
  ])("with scope %s requests %s", async (scope, path) => {
    respondWith({ projects: [] });

    await listProjects({ scope });

    expect(mockedApiFetch).toHaveBeenCalledWith(path);
    expect(mockedHandle).toHaveBeenCalledWith(fakeResponse);
  });

  it("prints nothing when the API response is handled as a failure", async () => {
    respondWith(null);

    await listProjects({});

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints a message when there are no projects", async () => {
    respondWith({ projects: [] });

    await listProjects({});

    expect(loggedLines()).toEqual(["No projects found."]);
  });

  it("prints one line per project with team or owner information", async () => {
    respondWith({
      projects: [
        makeProject({ id: "p1", name: "Alpha", updated_at: "2024-02-01" }),
        makeProject({
          id: "p2",
          name: "Beta",
          updated_at: "2024-03-01",
          team: { id: "t1", name: "Core" },
        }),
        makeProject({ id: "p3", name: "Gamma", updated_at: "2024-04-01", owner: null }),
        makeProject({
          id: "p4",
          name: "Delta",
          updated_at: "2024-05-01",
          owner: { id: "u2", full_name: null },
        }),
      ],
    });

    await listProjects({ scope: "all" });

    expect(loggedLines()).toEqual([
      "p1 -- Alpha -- owner: Ada Lovelace -- updated 2024-02-01",
      "p2 -- Beta -- shared with Core -- updated 2024-03-01",
      "p3 -- Gamma -- owner: Unknown -- updated 2024-04-01",
      "p4 -- Delta -- owner: Unknown -- updated 2024-05-01",
    ]);
  });
});

describe("showProject", () => {
  it("requests the project by id", async () => {
    respondWith(makeProject());

    await showProject("abc-123");

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/abc-123");
    expect(mockedHandle).toHaveBeenCalledWith(fakeResponse);
  });

  it("prints nothing when the API response is handled as a failure", async () => {
    respondWith(null);

    await showProject("p1");

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints owner, description and edit permission when present", async () => {
    respondWith(
      makeProject({
        description: "The first one",
        permissions: { canEdit: true, canManageSharing: false },
      }),
    );

    await showProject("p1");

    expect(loggedLines()).toEqual([
      "Alpha (p1)",
      "Owner: Ada Lovelace",
      "Description: The first one",
      "You can edit: true",
    ]);
  });

  it("prints the team instead of the owner and omits missing optional fields", async () => {
    respondWith(makeProject({ team: { id: "t1", name: "Core" } }));

    await showProject("p1");

    expect(loggedLines()).toEqual(["Alpha (p1)", "Shared with team Core"]);
  });

  it("falls back to Unknown owner and skips an empty description", async () => {
    respondWith(
      makeProject({
        owner: null,
        description: "",
        permissions: { canEdit: false, canManageSharing: true },
      }),
    );

    await showProject("p1");

    expect(loggedLines()).toEqual(["Alpha (p1)", "Owner: Unknown", "You can edit: false"]);
  });
});

describe("createProject", () => {
  it("POSTs name, description and team id", async () => {
    respondWith(makeProject({ id: "new1", name: "Alpha" }));

    await createProject("Alpha", { description: "Desc", team: "t1" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects", {
      method: "POST",
      body: '{"name":"Alpha","description":"Desc","teamId":"t1"}',
    });
    expect(mockedHandle).toHaveBeenCalledWith(fakeResponse);
    expect(loggedLines()).toEqual(['Created project new1 "Alpha".']);
  });

  it("omits unset optional fields from the request body", async () => {
    respondWith(makeProject());

    await createProject("Alpha", {});

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects", {
      method: "POST",
      body: '{"name":"Alpha"}',
    });
  });

  it("prints nothing when the API response is handled as a failure", async () => {
    respondWith(null);

    await createProject("Alpha", {});

    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("updateProject", () => {
  it("errors and sets exit code 1 when no fields are given, without calling the API", async () => {
    await updateProject("p1", {});

    expect(errorSpy).toHaveBeenCalledWith(
      "Error: nothing to update -- pass --name, --description, or --team.",
    );
    expect(process.exitCode).toBe(1);
    expect(mockedApiFetch).not.toHaveBeenCalled();
    expect(mockedHandle).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("PATCHes all provided fields, mapping team to teamId", async () => {
    respondWith(makeProject({ id: "p1", name: "Renamed" }));

    await updateProject("p1", { name: "Renamed", description: "New desc", team: "t2" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1", {
      method: "PATCH",
      body: '{"name":"Renamed","description":"New desc","teamId":"t2"}',
    });
    expect(mockedHandle).toHaveBeenCalledWith(fakeResponse);
    expect(loggedLines()).toEqual(['Updated project p1 "Renamed".']);
  });

  it("sends only the fields that were provided", async () => {
    respondWith(makeProject());

    await updateProject("p1", { name: "Only name" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1", {
      method: "PATCH",
      body: '{"name":"Only name"}',
    });
  });

  it("treats an empty-string description as a field to update", async () => {
    respondWith(makeProject());

    await updateProject("p1", { description: "" });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1", {
      method: "PATCH",
      body: '{"description":""}',
    });
  });

  it("prints nothing and leaves exit code alone when the API response is handled as a failure", async () => {
    respondWith(null);

    await updateProject("p1", { name: "X" });

    expect(logSpy).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(originalExitCode);
  });
});

describe("deleteProject", () => {
  it("sends a DELETE request and confirms deletion", async () => {
    respondWith({});

    await deleteProject("p9");

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p9", { method: "DELETE" });
    expect(mockedHandle).toHaveBeenCalledWith(fakeResponse);
    expect(loggedLines()).toEqual(["Deleted project p9."]);
  });

  it("still confirms deletion when the handled body is undefined", async () => {
    respondWith(undefined);

    await deleteProject("p9");

    expect(loggedLines()).toEqual(["Deleted project p9."]);
  });

  it("prints nothing when the API response is handled as a failure", async () => {
    respondWith(null);

    await deleteProject("p9");

    expect(logSpy).not.toHaveBeenCalled();
  });
});
