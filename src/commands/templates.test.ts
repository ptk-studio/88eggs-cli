import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import { cloneTemplate, listTemplates, showTemplate } from "./templates.js";

const mockedApiFetch = vi.mocked(apiFetch);
const mockedHandleApiResponse = vi.mocked(handleApiResponse);

const fetchSentinel = Promise.resolve("fetch-result") as unknown as ReturnType<typeof apiFetch>;

let logSpy: ReturnType<typeof vi.spyOn>;

function loggedLines(): string[] {
  return logSpy.mock.calls.map((args) => args.join(" "));
}

beforeEach(() => {
  vi.resetAllMocks();
  mockedApiFetch.mockReturnValue(fetchSentinel);
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("listTemplates", () => {
  it("requests /templates with no query string when no options are set", async () => {
    mockedHandleApiResponse.mockResolvedValue({ templates: [] });

    await listTemplates({});

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith("/templates");
    expect(mockedHandleApiResponse).toHaveBeenCalledWith(fetchSentinel);
  });

  it("appends defined options as a query string", async () => {
    mockedHandleApiResponse.mockResolvedValue({ templates: [] });

    await listTemplates({ type: "data-table", q: "sales", page: "2", limit: undefined });

    expect(mockedApiFetch).toHaveBeenCalledWith("/templates?type=data-table&q=sales&page=2");
  });

  it("prints a message when no templates are returned", async () => {
    mockedHandleApiResponse.mockResolvedValue({ templates: [] });

    await listTemplates({});

    expect(loggedLines()).toEqual(["No templates found."]);
  });

  it("prints one line per template, using an empty string for a null description", async () => {
    mockedHandleApiResponse.mockResolvedValue({
      templates: [
        {
          id: "t1",
          name: "Weekly ETL",
          description: "Runs every week",
          type: "pipeline-definition",
          created_at: "2024-01-01T00:00:00Z",
        },
        {
          id: "t2",
          name: "Customers",
          description: null,
          type: "data-table",
          created_at: "2024-01-02T00:00:00Z",
        },
      ],
    });

    await listTemplates({});

    expect(loggedLines()).toEqual([
      "t1 -- Weekly ETL -- [pipeline-definition] -- Runs every week",
      "t2 -- Customers -- [data-table] -- ",
    ]);
  });

  it("prints nothing when the API response handler returns no body", async () => {
    mockedHandleApiResponse.mockResolvedValue(undefined);

    await listTemplates({ q: "x" });

    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("showTemplate", () => {
  it("requests the template by id", async () => {
    mockedHandleApiResponse.mockResolvedValue(undefined);

    await showTemplate("tmpl_123");

    expect(mockedApiFetch).toHaveBeenCalledWith("/templates/tmpl_123");
    expect(mockedHandleApiResponse).toHaveBeenCalledWith(fetchSentinel);
  });

  it("prints name, id, type and description", async () => {
    mockedHandleApiResponse.mockResolvedValue({
      id: "tmpl_123",
      name: "Weekly ETL",
      description: "Runs every week",
      type: "pipeline-definition",
      created_at: "2024-01-01T00:00:00Z",
      content: { steps: [] },
    });

    await showTemplate("tmpl_123");

    expect(loggedLines()).toEqual([
      "Weekly ETL (tmpl_123)",
      "Type: pipeline-definition",
      "Runs every week",
    ]);
  });

  it("omits the description line when the description is null or empty", async () => {
    mockedHandleApiResponse.mockResolvedValueOnce({
      id: "a",
      name: "A",
      description: null,
      type: "data-table",
      created_at: "2024-01-01T00:00:00Z",
    });
    mockedHandleApiResponse.mockResolvedValueOnce({
      id: "b",
      name: "B",
      description: "",
      type: "data-table",
      created_at: "2024-01-01T00:00:00Z",
    });

    await showTemplate("a");
    await showTemplate("b");

    expect(loggedLines()).toEqual(["A (a)", "Type: data-table", "B (b)", "Type: data-table"]);
  });

  it("prints nothing when the API response handler returns no body", async () => {
    mockedHandleApiResponse.mockResolvedValue(undefined);

    await showTemplate("missing");

    expect(logSpy).not.toHaveBeenCalled();
  });
});

describe("cloneTemplate", () => {
  it("POSTs projectId and name to the clone endpoint", async () => {
    mockedHandleApiResponse.mockResolvedValue({ id: "new_1" });

    await cloneTemplate("tmpl_123", { project: "p1", name: "My copy" });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = mockedApiFetch.mock.calls[0];
    expect(path).toBe("/templates/tmpl_123/clone");
    expect(init).toMatchObject({ method: "POST" });
    expect(JSON.parse((init as { body: string }).body)).toEqual({
      projectId: "p1",
      name: "My copy",
    });
    expect(mockedHandleApiResponse).toHaveBeenCalledWith(fetchSentinel);
  });

  it("drops unset options from the request body", async () => {
    mockedHandleApiResponse.mockResolvedValue({ id: "new_1" });

    await cloneTemplate("tmpl_123", {});

    const [, init] = mockedApiFetch.mock.calls[0];
    expect((init as { body: string }).body).toBe("{}");
  });

  it("prints the new id and quoted name when a name is returned", async () => {
    mockedHandleApiResponse.mockResolvedValue({ id: "new_1", name: "My copy" });

    await cloneTemplate("tmpl_123", { project: "p1" });

    expect(loggedLines()).toEqual(['Cloned template into new_1 "My copy".']);
  });

  it("prints only the new id when no name is returned", async () => {
    mockedHandleApiResponse.mockResolvedValue({ id: "new_1" });

    await cloneTemplate("tmpl_123", { project: "p1" });

    expect(loggedLines()).toEqual(["Cloned template into new_1."]);
  });

  it("prints nothing when the API response handler returns no body", async () => {
    mockedHandleApiResponse.mockResolvedValue(undefined);

    await cloneTemplate("tmpl_123", { project: "p1" });

    expect(logSpy).not.toHaveBeenCalled();
  });
});
