import { describe, expect, it } from "vitest";
import { query } from "./query.js";

describe("query", () => {
  it("returns an empty string when no params are set", () => {
    expect(query({})).toBe("");
    expect(query({ projectId: undefined, status: "" })).toBe("");
  });

  it("formats defined non-empty params with a leading question mark", () => {
    expect(query({ projectId: "p1", status: "archived" })).toBe("?projectId=p1&status=archived");
    expect(query({ q: "hello world" })).toBe("?q=hello+world");
  });

  it("omits undefined and empty-string entries while keeping other strings", () => {
    expect(
      query({
        projectId: "p1",
        status: undefined,
        q: "",
        page: "0",
        archived: "false",
      }),
    ).toBe("?projectId=p1&page=0&archived=false");
  });
});
