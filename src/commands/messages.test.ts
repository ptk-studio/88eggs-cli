import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

vi.mock("../lib/api.js", () => ({
  apiFetch: vi.fn(),
  handleApiResponse: vi.fn(),
}));

import { apiFetch, handleApiResponse } from "../lib/api.js";
import { listMessages, readMessage } from "./messages.js";

describe("messages commands", () => {
  let logSpy: MockInstance;
  const fetchResult = { sentinel: "apiFetch-result" } as never;

  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(handleApiResponse).mockReset();
    vi.mocked(apiFetch).mockReturnValue(fetchResult);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
  });

  describe("listMessages", () => {
    it("fetches /messages and passes the fetch result to handleApiResponse", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue({ messages: [], unreadCount: 0 });

      await listMessages();

      expect(apiFetch).toHaveBeenCalledTimes(1);
      expect(apiFetch).toHaveBeenCalledWith("/messages");
      expect(handleApiResponse).toHaveBeenCalledTimes(1);
      expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    });

    it("prints a summary line followed by one line per message", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue({
        messages: [
          {
            id: "m1",
            subject: "Hello",
            body: "hi there",
            read_at: "2024-01-02T00:00:00Z",
            created_at: "2024-01-01T00:00:00Z",
          },
          {
            id: "m2",
            subject: null,
            body: null,
            read_at: null,
            created_at: "2024-01-03T00:00:00Z",
          },
        ],
        unreadCount: 1,
      });

      await listMessages();

      expect(logSpy.mock.calls).toEqual([
        ["2 message(s), 1 unread."],
        ["  m1 -- Hello -- 2024-01-01T00:00:00Z"],
        ["* m2 -- (no subject) -- 2024-01-03T00:00:00Z"],
      ]);
    });

    it("prints only the summary when there are no messages", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue({ messages: [], unreadCount: 0 });

      await listMessages();

      expect(logSpy.mock.calls).toEqual([["0 message(s), 0 unread."]]);
    });

    it("prints nothing when handleApiResponse returns null", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue(null);

      await expect(listMessages()).resolves.toBeUndefined();

      expect(logSpy).not.toHaveBeenCalled();
    });
  });

  describe("readMessage", () => {
    it("POSTs to /messages/:id/read and passes the fetch result to handleApiResponse", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue({});

      await readMessage("m42");

      expect(apiFetch).toHaveBeenCalledTimes(1);
      expect(apiFetch).toHaveBeenCalledWith("/messages/m42/read", { method: "POST" });
      expect(handleApiResponse).toHaveBeenCalledWith(fetchResult);
    });

    it("confirms the message was marked read on success", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue({ ok: true });

      await readMessage("m42");

      expect(logSpy.mock.calls).toEqual([["Marked message m42 read."]]);
    });

    it("prints nothing when handleApiResponse returns null", async () => {
      vi.mocked(handleApiResponse).mockResolvedValue(null);

      await expect(readMessage("m42")).resolves.toBeUndefined();

      expect(logSpy).not.toHaveBeenCalled();
    });
  });
});
