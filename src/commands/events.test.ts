import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import { listEvents, listEventTypes, showEvent } from "./events.js";

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandle = vi.mocked(handleApiResponse);

// Opaque value standing in for whatever apiFetch returns; we only check it is
// handed straight to handleApiResponse.
const FETCH_RESULT = { sentinel: "fetch-result" };

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "ev1",
    event_type_key: "task.completed",
    entity_id: "ent1",
    task_run_id: null,
    project_id: "p1",
    payload: {},
    name: null,
    created_by: null,
    created_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

let logSpy: ReturnType<typeof vi.spyOn>;

function loggedLines(): unknown[] {
  return logSpy.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  mockedApiFetch.mockReset();
  mockedHandle.mockReset();
  mockedApiFetch.mockReturnValue(FETCH_RESULT as never);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  logSpy.mockRestore();
});

describe("listEventTypes", () => {
  it("fetches /event-types and passes the fetch result to handleApiResponse", async () => {
    mockedHandle.mockResolvedValue({ event_types: [] } as never);

    await listEventTypes();

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith("/event-types");
    expect(mockedHandle).toHaveBeenCalledWith(FETCH_RESULT);
  });

  it("prints one line per event type with comma-joined payload field names", async () => {
    mockedHandle.mockResolvedValue({
      event_types: [
        {
          key: "task.completed",
          label: "Task completed",
          description: "A task finished",
          entity_table: "tasks",
          payload_fields: [
            { name: "duration", type: "number" },
            { name: "status", type: "string" },
          ],
        },
        {
          key: "app.created",
          label: "App created",
          description: "An app was made",
          entity_table: "apps",
          payload_fields: [],
        },
      ],
    } as never);

    await listEventTypes();

    expect(loggedLines()).toEqual([
      "task.completed -- Task completed -- A task finished -- fields: duration, status",
      "app.created -- App created -- An app was made -- fields: ",
    ]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    mockedHandle.mockResolvedValue(null as never);

    await listEventTypes();

    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("listEvents", () => {
  const emptyPage = { events: [], page: 1, limit: 20, total: 0 };

  it("uses /events with no query string when no options are given", async () => {
    mockedHandle.mockResolvedValue(emptyPage as never);

    await listEvents({});

    expect(mockedApiFetch).toHaveBeenCalledWith("/events");
    expect(mockedHandle).toHaveBeenCalledWith(FETCH_RESULT);
  });

  it("uses the project-scoped path when a project is given", async () => {
    mockedHandle.mockResolvedValue(emptyPage as never);

    await listEvents({ project: "p1" });

    expect(mockedApiFetch).toHaveBeenCalledWith("/projects/p1/events");
  });

  it("appends type, page and limit as query params in that order", async () => {
    mockedHandle.mockResolvedValue(emptyPage as never);

    await listEvents({ project: "p1", type: "task.completed", page: "2", limit: "50" });

    expect(mockedApiFetch).toHaveBeenCalledWith(
      "/projects/p1/events?type=task.completed&page=2&limit=50",
    );
  });

  it("omits empty-string and undefined options from the query", async () => {
    mockedHandle.mockResolvedValue(emptyPage as never);

    await listEvents({ type: "", page: "3", limit: undefined });

    expect(mockedApiFetch).toHaveBeenCalledWith("/events?page=3");
  });

  it("prints 'No events found.' and no footer when the list is empty", async () => {
    mockedHandle.mockResolvedValue(emptyPage as never);

    await listEvents({});

    expect(loggedLines()).toEqual(["No events found."]);
  });

  it("prints formatted event lines followed by a pagination footer", async () => {
    mockedHandle.mockResolvedValue({
      events: [
        makeEvent({ id: "ev1", name: "Build", task_run_id: "tr1" }),
        makeEvent({
          id: "ev2",
          event_type_key: "app.created",
          name: null,
          task_run_id: null,
          created_at: "2024-02-02T10:00:00Z",
        }),
      ],
      page: 2,
      limit: 10,
      total: 12,
    } as never);

    await listEvents({ page: "2", limit: "10" });

    expect(loggedLines()).toEqual([
      'ev1 -- task.completed "Build" -- task run tr1 -- 2024-01-01T00:00:00Z',
      "ev2 -- app.created -- 2024-02-02T10:00:00Z",
      "-- page 2 (limit 10, total 12)",
    ]);
  });

  it("omits the name segment for an empty-string name", async () => {
    mockedHandle.mockResolvedValue({
      events: [makeEvent({ name: "", task_run_id: "tr9" })],
      page: 1,
      limit: 20,
      total: 1,
    } as never);

    await listEvents({});

    expect(loggedLines()[0]).toBe("ev1 -- task.completed -- task run tr9 -- 2024-01-01T00:00:00Z");
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    mockedHandle.mockResolvedValue(null as never);

    await listEvents({ project: "p1" });

    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showEvent", () => {
  it("fetches /events/:id and prints the formatted event line", async () => {
    mockedHandle.mockResolvedValue(
      makeEvent({ id: "ev42", name: "Deploy", task_run_id: "tr7" }) as never,
    );

    await showEvent("ev42");

    expect(mockedApiFetch).toHaveBeenCalledWith("/events/ev42");
    expect(mockedHandle).toHaveBeenCalledWith(FETCH_RESULT);
    expect(loggedLines()).toEqual([
      'ev42 -- task.completed "Deploy" -- task run tr7 -- 2024-01-01T00:00:00Z',
    ]);
  });

  it("prints a minimal line when name and task run are null", async () => {
    mockedHandle.mockResolvedValue(makeEvent({ id: "ev5" }) as never);

    await showEvent("ev5");

    expect(loggedLines()).toEqual(["ev5 -- task.completed -- 2024-01-01T00:00:00Z"]);
  });

  it("prints nothing when handleApiResponse yields no body", async () => {
    mockedHandle.mockResolvedValue(null as never);

    await showEvent("missing");

    expect(mockedApiFetch).toHaveBeenCalledWith("/events/missing");
    expect(logSpy).not.toHaveBeenCalled();
  });
});
