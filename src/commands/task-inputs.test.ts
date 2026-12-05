import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import { listTaskInputs, saveTaskInputs, showTaskInput } from "./task-inputs.js";

const fetchResult = { marker: "apiFetch-result" };

function respond(body: unknown) {
  vi.mocked(handleApiResponse).mockResolvedValueOnce(body as never);
}

function logged(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map((args) => args.join(" "));
}

describe("task-inputs commands", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let originalExitCode: typeof process.exitCode;

  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(handleApiResponse).mockReset();
    vi.mocked(apiFetch).mockReturnValue(fetchResult as never);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    originalExitCode = process.exitCode;
  });

  afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
    process.exitCode = originalExitCode;
  });

  describe("listTaskInputs", () => {
    it("fetches /task-inputs without a query when no project is given", async () => {
      respond({ templates: [] });

      await listTaskInputs({});

      expect(apiFetch).toHaveBeenCalledWith("/task-inputs");
      expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    });

    it("adds an encoded projectId query when a project is given", async () => {
      respond({ templates: [] });

      await listTaskInputs({ project: "my project/1" });

      expect(apiFetch).toHaveBeenCalledWith("/task-inputs?projectId=my%20project%2F1");
    });

    it("prints a message when there are no templates", async () => {
      respond({ templates: [] });

      await listTaskInputs({});

      expect(logged(logSpy)).toEqual(["No task inputs found."]);
    });

    it("prints one line per template with optional slug and published marker", async () => {
      respond({
        templates: [
          {
            id: "t1",
            name: "Alpha",
            description: null,
            inputs: {},
            task: { slug: "do-thing" },
            published: true,
          },
          {
            id: "t2",
            name: "Beta",
            description: "d",
            inputs: {},
            task: { slug: null },
            published: false,
          },
          { id: "t3", name: "Gamma", description: null, inputs: {}, task: null },
        ],
      });

      await listTaskInputs({});

      expect(logged(logSpy)).toEqual([
        "t1 -- Alpha -- do-thing (published)",
        "t2 -- Beta",
        "t3 -- Gamma",
      ]);
    });

    it("prints nothing when the API response is not usable", async () => {
      respond(undefined);

      await listTaskInputs({});

      expect(logSpy).not.toHaveBeenCalled();
    });
  });

  describe("showTaskInput", () => {
    it("fetches the template by id and prints all details", async () => {
      respond({
        id: "t1",
        name: "Alpha",
        description: "A preset",
        inputs: { a: 1, b: "x" },
        task: { slug: "do-thing" },
      });

      await showTaskInput("t1");

      expect(apiFetch).toHaveBeenCalledWith("/task-inputs/t1");
      expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
      expect(logged(logSpy)).toEqual([
        "Alpha (t1)",
        "Task: do-thing",
        "A preset",
        'Inputs: {"a":1,"b":"x"}',
      ]);
    });

    it("omits the task and description lines when absent", async () => {
      respond({ id: "t2", name: "Beta", description: null, inputs: {}, task: null });

      await showTaskInput("t2");

      expect(logged(logSpy)).toEqual(["Beta (t2)", "Inputs: {}"]);
    });

    it("prints nothing when the API response is not usable", async () => {
      respond(undefined);

      await showTaskInput("t3");

      expect(logSpy).not.toHaveBeenCalled();
    });
  });

  describe("saveTaskInputs", () => {
    it("errors and sets exitCode when name is missing, without calling the API", async () => {
      await saveTaskInputs("run1", {});

      expect(errorSpy).toHaveBeenCalledWith("Error: --name is required.");
      expect(process.exitCode).toBe(1);
      expect(apiFetch).not.toHaveBeenCalled();
      expect(handleApiResponse).not.toHaveBeenCalled();
    });

    it("treats an empty name as missing", async () => {
      await saveTaskInputs("run1", { name: "" });

      expect(errorSpy).toHaveBeenCalledWith("Error: --name is required.");
      expect(process.exitCode).toBe(1);
      expect(apiFetch).not.toHaveBeenCalled();
    });

    it("POSTs name and description to the task run's templates endpoint", async () => {
      respond({ id: "t9", name: "Saved", description: "desc", inputs: {} });

      await saveTaskInputs("run1", { name: "Saved", description: "desc" });

      expect(apiFetch).toHaveBeenCalledTimes(1);
      const [path, init] = vi.mocked(apiFetch).mock.calls[0] as [string, RequestInit];
      expect(path).toBe("/task-runs/run1/templates");
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body as string)).toEqual({ name: "Saved", description: "desc" });
      expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
      expect(logged(logSpy)).toEqual([
        `Saved task run run1's inputs as task input t9 "Saved".`,
      ]);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it("sends only the name when no description is given", async () => {
      respond({ id: "t9", name: "Saved", description: null, inputs: {} });

      await saveTaskInputs("run1", { name: "Saved" });

      const [, init] = vi.mocked(apiFetch).mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toEqual({ name: "Saved" });
    });

    it("prints nothing when the API response is not usable", async () => {
      respond(undefined);

      await saveTaskInputs("run1", { name: "Saved" });

      expect(logSpy).not.toHaveBeenCalled();
    });
  });
});
