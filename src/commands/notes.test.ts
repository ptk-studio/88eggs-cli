import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { apiFetch, handleApiResponse } from "../lib/api.js";
import { createNote, listNotes, showNote, showNoteByPath, updateNote } from "./notes.js";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

vi.mock("node:fs", () => ({
  readFileSync: vi.fn(),
}));

const FETCH_RESULT = { sentinel: "apiFetch-result" };

let logSpy: MockInstance;
let errorSpy: MockInstance;
let originalExitCode: typeof process.exitCode;

function respond(value: unknown): void {
  vi.mocked(handleApiResponse).mockResolvedValue(value as never);
}

function fetchUrl(callIndex = 0): string {
  return vi.mocked(apiFetch).mock.calls[callIndex][0] as string;
}

function fetchInit(callIndex = 0): { method?: string; body?: string } {
  return vi.mocked(apiFetch).mock.calls[callIndex][1] as { method?: string; body?: string };
}

function sentBody(callIndex = 0): Record<string, unknown> {
  return JSON.parse(fetchInit(callIndex).body as string);
}

function logged(): unknown[] {
  return logSpy.mock.calls.map((c) => c[0]);
}

function errored(): unknown[] {
  return errorSpy.mock.calls.map((c) => c[0]);
}

const note = {
  id: "n1",
  project_id: "p1",
  created_by: null,
  path: "getting-started",
  parent_path: null as string | null,
  name: "Getting Started",
  content: "# Hello",
  archived: false,
  created_at: "2024-01-01T00:00:00Z",
  updated_at: "2024-01-01T00:00:00Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  originalExitCode = process.exitCode;
  process.exitCode = undefined;
  vi.mocked(apiFetch).mockReturnValue(FETCH_RESULT as never);
  respond(null);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = originalExitCode;
});

describe("listNotes", () => {
  it("requests the bare project notes URL when no filters are set", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1" });
    expect(fetchUrl()).toBe("/projects/p1/notes");
    expect(handleApiResponse).toHaveBeenCalledWith(FETCH_RESULT);
  });

  it("sends an empty parent_path for --roots, taking precedence over --parent", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1", roots: true, parent: "docs" });
    expect(fetchUrl()).toBe("/projects/p1/notes?parent_path=");
  });

  it("sends parent_path for --parent, including an explicit empty string", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1", parent: "docs.v1" });
    await listNotes({ project: "p1", parent: "" });
    expect(fetchUrl(0)).toBe("/projects/p1/notes?parent_path=docs.v1");
    expect(fetchUrl(1)).toBe("/projects/p1/notes?parent_path=");
  });

  it("maps --all to archived=all (over --archived) and --archived to archived=true", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1", all: true, archived: true });
    await listNotes({ project: "p1", archived: true });
    expect(fetchUrl(0)).toBe("/projects/p1/notes?archived=all");
    expect(fetchUrl(1)).toBe("/projects/p1/notes?archived=true");
  });

  it("adds q, page and limit in order and omits empty ones", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1", parent: "a", q: "hello world", page: "2", limit: "10" });
    await listNotes({ project: "p1", q: "", page: "", limit: "" });
    expect(fetchUrl(0)).toBe("/projects/p1/notes?parent_path=a&q=hello+world&page=2&limit=10");
    expect(fetchUrl(1)).toBe("/projects/p1/notes");
  });

  it("prints 'No notes found.' for an empty list", async () => {
    respond({ notes: [], total: 0 });
    await listNotes({ project: "p1" });
    expect(logged()).toEqual(["No notes found."]);
  });

  it("prints nothing when the API response is not ok", async () => {
    respond(null);
    await listNotes({ project: "p1" });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("prints one line per note with parent, children and archived tags", async () => {
    const base = { ...note, content: undefined };
    respond({
      notes: [
        { ...base, has_children: false },
        {
          ...base,
          id: "n2",
          name: "Child",
          path: "child",
          parent_path: "getting-started",
          has_children: true,
          archived: true,
        },
        { ...base, id: "n3", name: "Kids", path: "kids", has_children: true },
      ],
      total: 3,
    });
    await listNotes({ project: "p1" });
    expect(logged()).toEqual([
      "n1 -- Getting Started -- getting-started",
      "n2 -- Child -- child (under getting-started, +children, archived)",
      "n3 -- Kids -- kids (+children)",
    ]);
  });
});

describe("showNote", () => {
  it("fetches the note by id and prints its details", async () => {
    respond(note);
    await showNote("n1");
    expect(fetchUrl()).toBe("/notes/n1");
    expect(logged()).toEqual([
      "Getting Started (n1)",
      "Project: p1",
      "Path: getting-started",
      "Parent: (top-level)",
      "--- content ---",
      "# Hello",
    ]);
  });

  it("shows the parent path and archived status, and blanks null content", async () => {
    respond({ ...note, parent_path: "docs", archived: true, content: null });
    await showNote("n1");
    expect(logged()).toEqual([
      "Getting Started (n1)",
      "Project: p1",
      "Path: getting-started",
      "Parent: docs",
      "Status: archived",
      "--- content ---",
      "",
    ]);
  });

  it("prints nothing when the API response is not ok", async () => {
    respond(null);
    await showNote("missing");
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showNoteByPath", () => {
  it("URL-encodes the path and prints the note", async () => {
    respond(note);
    await showNoteByPath({ project: "p1", path: "a b/c&d" });
    expect(fetchUrl()).toBe("/projects/p1/notes/by-path?path=a%20b%2Fc%26d");
    expect(logged()[0]).toBe("Getting Started (n1)");
  });

  it("prints nothing when the API response is not ok", async () => {
    respond(null);
    await showNoteByPath({ project: "p1", path: "x" });
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("createNote", () => {
  it("POSTs name and path only when no content or parent is given", async () => {
    respond(note);
    await createNote("Getting Started", { project: "p1", path: "getting-started" });
    expect(fetchUrl()).toBe("/projects/p1/notes");
    expect(fetchInit().method).toBe("POST");
    expect(sentBody()).toEqual({ name: "Getting Started", path: "getting-started" });
    expect(logged()).toEqual([
      'Created note n1 "Getting Started" (path getting-started) in project p1.',
    ]);
  });

  it("includes inline content and parent_path when given", async () => {
    respond(note);
    await createNote("N", { project: "p1", path: "n", content: "# Body", parent: "docs" });
    expect(sentBody()).toEqual({ name: "N", path: "n", content: "# Body", parent_path: "docs" });
  });

  it("reads content from --content-file as utf8", async () => {
    vi.mocked(readFileSync).mockReturnValue("# From file");
    respond(note);
    await createNote("N", { project: "p1", path: "n", contentFile: "/tmp/note.md" });
    expect(readFileSync).toHaveBeenCalledWith("/tmp/note.md", "utf8");
    expect(sentBody()).toEqual({ name: "N", path: "n", content: "# From file" });
  });

  it("rejects passing both --content and --content-file", async () => {
    await createNote("N", { project: "p1", path: "n", content: "x", contentFile: "f.md" });
    expect(errored()).toEqual(["Error: pass only one of --content or --content-file."]);
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
    expect(readFileSync).not.toHaveBeenCalled();
  });

  it("reports a read error from --content-file and does not call the API", async () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error("ENOENT: no such file");
    });
    await createNote("N", { project: "p1", path: "n", contentFile: "missing.md" });
    expect(errored()).toEqual(["Error: could not read --content-file: ENOENT: no such file"]);
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("uses a generic message when the read fails with a non-Error value", async () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw "boom";
    });
    await createNote("N", { project: "p1", path: "n", contentFile: "bad.md" });
    expect(errored()).toEqual(["Error: could not read --content-file."]);
    expect(process.exitCode).toBe(1);
  });

  it("prints nothing when the API response is not ok", async () => {
    respond(null);
    await createNote("N", { project: "p1", path: "n" });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("updateNote", () => {
  it("errors and skips the API when nothing would change", async () => {
    await updateNote("n1", {});
    expect(errored()).toEqual([
      "Error: nothing to update -- pass --name, --path, --content(-file), --parent/--top-level, --archive, or --restore.",
    ]);
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("PATCHes the provided fields", async () => {
    respond(note);
    await updateNote("n1", { name: "New", path: "new-path", content: "c", parent: "docs" });
    expect(fetchUrl()).toBe("/notes/n1");
    expect(fetchInit().method).toBe("PATCH");
    expect(sentBody()).toEqual({ name: "New", path: "new-path", content: "c", parent_path: "docs" });
    expect(logged()).toEqual(['Updated note n1 "Getting Started" (path getting-started).']);
  });

  it("--top-level sets an empty parent_path, taking precedence over --parent", async () => {
    respond(note);
    await updateNote("n1", { topLevel: true, parent: "docs" });
    expect(sentBody()).toEqual({ parent_path: "" });
  });

  it("maps --archive and --restore to the archived flag", async () => {
    respond({ ...note, archived: true });
    await updateNote("n1", { archive: true });
    await updateNote("n1", { restore: true });
    await updateNote("n1", { archive: true, restore: true });
    expect(sentBody(0)).toEqual({ archived: true });
    expect(sentBody(1)).toEqual({ archived: false });
    expect(sentBody(2)).toEqual({ archived: false });
    expect(logged()[0]).toBe('Updated note n1 "Getting Started" (path getting-started, archived).');
  });

  it("sends content read from --content-file", async () => {
    vi.mocked(readFileSync).mockReturnValue("file body");
    respond(note);
    await updateNote("n1", { contentFile: "n.md" });
    expect(sentBody()).toEqual({ content: "file body" });
  });

  it("rejects passing both --content and --content-file", async () => {
    await updateNote("n1", { content: "x", contentFile: "f.md", name: "N" });
    expect(errored()).toEqual(["Error: pass only one of --content or --content-file."]);
    expect(process.exitCode).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("prints nothing when the API response is not ok", async () => {
    respond(null);
    await updateNote("n1", { name: "N" });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(logSpy).not.toHaveBeenCalled();
  });
});
