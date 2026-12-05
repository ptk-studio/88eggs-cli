import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import {
  acceptInvitation,
  createTeam,
  declineInvitation,
  deleteTeam,
  inviteToTeam,
  listTeamInvitations,
  listTeamMembers,
  listTeams,
  removeTeamMember,
  revokeTeamInvitation,
  showTeam,
  updateTeam,
} from "./teams.js";

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandle = vi.mocked(handleApiResponse);

// Sentinel returned by apiFetch so we can check it is what gets handed to handleApiResponse.
const fetchResult = { sentinel: "apiFetch-result" };

let logSpy: ReturnType<typeof vi.spyOn>;
let errorSpy: ReturnType<typeof vi.spyOn>;
let originalExitCode: typeof process.exitCode;

function respondWith(value: unknown): void {
  mockedHandle.mockResolvedValue(value as never);
}

function logged(): unknown[] {
  return logSpy.mock.calls.map((c) => c[0]);
}

function lastInit(): { method?: string; body?: string } | undefined {
  return mockedApiFetch.mock.calls.at(-1)?.[1] as { method?: string; body?: string } | undefined;
}

beforeEach(() => {
  mockedApiFetch.mockReset();
  mockedHandle.mockReset();
  mockedApiFetch.mockReturnValue(fetchResult as never);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  originalExitCode = process.exitCode;
});

afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  process.exitCode = originalExitCode;
});

describe("listTeams", () => {
  it("fetches /teams and passes the fetch result to handleApiResponse", async () => {
    respondWith({ teams: [] });
    await listTeams();
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams");
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
  });

  it("prints a message when the user is in no teams", async () => {
    respondWith({ teams: [] });
    await listTeams();
    expect(logged()).toEqual(["You're not in any teams."]);
  });

  it("prints one line per team, including the role only when present", async () => {
    respondWith({
      teams: [
        { id: "t1", name: "Alpha", role: "owner", created_at: "2024-01-01" },
        { id: "t2", name: "Beta", created_at: "2024-01-02" },
      ],
    });
    await listTeams();
    expect(logged()).toEqual(["t1 -- Alpha (owner)", "t2 -- Beta"]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await listTeams();
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showTeam", () => {
  it("fetches the team by id", async () => {
    respondWith({ id: "t1", name: "Alpha", created_at: "x", members: [] });
    await showTeam("t1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1");
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
  });

  it("prints the header with role and each member, blanking a missing email", async () => {
    respondWith({
      id: "t1",
      name: "Alpha",
      role: "admin",
      created_at: "x",
      members: [
        { user_id: "u1", email: "a@example.com", role: "owner" },
        { user_id: "u2", role: "member" },
      ],
    });
    await showTeam("t1");
    expect(logged()).toEqual([
      "Alpha (t1) -- you are admin",
      "Members:",
      "  u1 -- a@example.com (owner)",
      "  u2 --  (member)",
    ]);
  });

  it("omits the role suffix and tolerates a missing members array", async () => {
    respondWith({ id: "t1", name: "Alpha", created_at: "x" });
    await showTeam("t1");
    expect(logged()).toEqual(["Alpha (t1)", "Members:"]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await showTeam("t1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("createTeam", () => {
  it("POSTs the name as JSON to /teams and reports the created team", async () => {
    respondWith({ id: "t9", name: "New Team", created_at: "x" });
    await createTeam("New Team");
    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch.mock.calls[0][0]).toBe("/teams");
    const init = lastInit();
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body ?? "")).toEqual({ name: "New Team" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual([`Created team t9 "New Team" -- you're the owner.`]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await createTeam("New Team");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("updateTeam", () => {
  it("errors, sets exitCode 1 and makes no request when name is not given", async () => {
    await updateTeam("t1", {});
    expect(errorSpy).toHaveBeenCalledWith("Error: nothing to update -- pass --name.");
    expect(process.exitCode).toBe(1);
    expect(mockedApiFetch).not.toHaveBeenCalled();
    expect(mockedHandle).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("PATCHes the new name and reports the rename", async () => {
    respondWith({ id: "t1", name: "Renamed", created_at: "x" });
    await updateTeam("t1", { name: "Renamed" });
    expect(mockedApiFetch.mock.calls[0][0]).toBe("/teams/t1");
    const init = lastInit();
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body ?? "")).toEqual({ name: "Renamed" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual([`Renamed team t1 to "Renamed".`]);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("treats an empty-string name as a value to send (only undefined is rejected)", async () => {
    respondWith({ id: "t1", name: "", created_at: "x" });
    await updateTeam("t1", { name: "" });
    expect(JSON.parse(lastInit()?.body ?? "")).toEqual({ name: "" });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await updateTeam("t1", { name: "Renamed" });
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("deleteTeam", () => {
  it("sends DELETE to the team and reports success", async () => {
    respondWith({});
    await deleteTeam("t1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1", { method: "DELETE" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Deleted team t1."]);
  });

  it("still reports success when the handled body is undefined (only null means failure)", async () => {
    respondWith(undefined);
    await deleteTeam("t1");
    expect(logged()).toEqual(["Deleted team t1."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await deleteTeam("t1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("listTeamMembers", () => {
  it("fetches members and prints one line each, blanking a missing email", async () => {
    respondWith({
      members: [
        { user_id: "u1", email: "a@example.com", role: "owner" },
        { user_id: "u2", role: "member" },
      ],
    });
    await listTeamMembers("t1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1/members");
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["u1 -- a@example.com (owner)", "u2 --  (member)"]);
  });

  it("prints nothing for an empty member list", async () => {
    respondWith({ members: [] });
    await listTeamMembers("t1");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await listTeamMembers("t1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("removeTeamMember", () => {
  it("sends DELETE to the member path and reports removal", async () => {
    respondWith({});
    await removeTeamMember("t1", "u2");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1/members/u2", { method: "DELETE" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Removed u2 from team t1."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await removeTeamMember("t1", "u2");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("listTeamInvitations", () => {
  it("prints a message when there are no pending invitations", async () => {
    respondWith({ invitations: [] });
    await listTeamInvitations("t1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1/invitations");
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["No pending invitations."]);
  });

  it("prints one line per invitation", async () => {
    respondWith({
      invitations: [
        { id: "i1", email: "a@example.com", created_at: "2024-01-01T00:00:00Z" },
        { id: "i2", email: "b@example.com", created_at: "2024-02-01T00:00:00Z" },
      ],
    });
    await listTeamInvitations("t1");
    expect(logged()).toEqual([
      "i1 -- a@example.com -- 2024-01-01T00:00:00Z",
      "i2 -- b@example.com -- 2024-02-01T00:00:00Z",
    ]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await listTeamInvitations("t1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("inviteToTeam", () => {
  it("POSTs the email as JSON and reports the invitation id", async () => {
    respondWith({ id: "i7", email: "c@example.com", created_at: "x" });
    await inviteToTeam("t1", "c@example.com");
    expect(mockedApiFetch.mock.calls[0][0]).toBe("/teams/t1/invitations");
    const init = lastInit();
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body ?? "")).toEqual({ email: "c@example.com" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Invited c@example.com to team t1 (invitation i7)."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await inviteToTeam("t1", "c@example.com");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("revokeTeamInvitation", () => {
  it("sends DELETE to the invitation path and reports revocation", async () => {
    respondWith({});
    await revokeTeamInvitation("t1", "i1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/teams/t1/invitations/i1", { method: "DELETE" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Revoked invitation i1."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await revokeTeamInvitation("t1", "i1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("acceptInvitation", () => {
  it("POSTs to the accept endpoint and reports acceptance", async () => {
    respondWith({});
    await acceptInvitation("i1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/invitations/i1/accept", { method: "POST" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Accepted invitation i1."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await acceptInvitation("i1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("declineInvitation", () => {
  it("POSTs to the decline endpoint and reports the decline", async () => {
    respondWith({});
    await declineInvitation("i1");
    expect(mockedApiFetch).toHaveBeenCalledWith("/invitations/i1/decline", { method: "POST" });
    expect(mockedHandle).toHaveBeenCalledWith(fetchResult);
    expect(logged()).toEqual(["Declined invitation i1."]);
  });

  it("prints nothing when handleApiResponse returns null", async () => {
    respondWith(null);
    await declineInvitation("i1");
    expect(logSpy).not.toHaveBeenCalled();
  });
});
