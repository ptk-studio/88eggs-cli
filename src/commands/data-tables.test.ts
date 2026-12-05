import { afterEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../lib/api.js")>("../lib/api.js");
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetch(...args) };
});

const { listRows, parseColumns } = await import("./data-tables.js");

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

describe("rows list query string", () => {
  afterEach(() => {
    apiFetch.mockReset();
    vi.restoreAllMocks();
    process.exitCode = 0;
  });

  async function requestedPath(options: Parameters<typeof listRows>[1]): Promise<string> {
    vi.spyOn(console, "log").mockImplementation(() => {});
    apiFetch.mockImplementation(() => json({ rows: [] }));
    await listRows("tbl1", options);
    return String(apiFetch.mock.calls[0][0]);
  }

  it("sends an empty value when --column is given with --value \"\"", async () => {
    expect(await requestedPath({ column: "status", value: "" })).toBe(
      "/data-tables/tbl1/rows?column=status&value=",
    );
  });

  it("encodes a non-empty value when --column is given", async () => {
    expect(await requestedPath({ column: "title", value: "a b" })).toBe(
      "/data-tables/tbl1/rows?column=title&value=a+b",
    );
  });

  it("sends no value when neither --column nor --value is given", async () => {
    expect(await requestedPath({ page: "2" })).toBe("/data-tables/tbl1/rows?page=2");
  });

  it("keeps sending a non-empty --value without --column, as before", async () => {
    expect(await requestedPath({ value: "x" })).toBe("/data-tables/tbl1/rows?value=x");
  });
});

describe("parseColumns", () => {
  it("defaults label to key when omitted or blank", () => {
    expect(parseColumns(["title:text"])).toEqual([
      { key: "title", label: "title", type: "text" },
    ]);
    expect(parseColumns(["count:number:"])).toEqual([
      { key: "count", label: "count", type: "number" },
    ]);
    expect(parseColumns(["flag:boolean:   "])).toEqual([
      { key: "flag", label: "flag", type: "boolean" },
    ]);
  });

  it("keeps extra colons in label", () => {
    expect(parseColumns(["a:text:x:y"])).toEqual([
      { key: "a", label: "x:y", type: "text" },
    ]);
  });

  it("trims key, type, and label parts", () => {
    expect(parseColumns(["  a  :  textarea  :  My Label  "])).toEqual([
      { key: "a", label: "My Label", type: "textarea" },
    ]);
    expect(parseColumns(["  media  :  asset  "])).toEqual([
      { key: "media", label: "media", type: "asset" },
    ]);
  });

  it("throws on missing key or type", () => {
    expect(() => parseColumns([":text"])).toThrow(/Invalid --column/);
    expect(() => parseColumns(["  :text:Label"])).toThrow(/Invalid --column/);
    expect(() => parseColumns(["a"])).toThrow(/Invalid --column/);
    expect(() => parseColumns(["a:"])).toThrow(/Invalid --column/);
    expect(() => parseColumns(["a:   :Label"])).toThrow(/Invalid --column/);
    expect(() => parseColumns([""])).toThrow(/Invalid --column/);
  });

  it("throws on a type not in COLUMN_TYPES", () => {
    expect(() => parseColumns(["a:date"])).toThrow(/Invalid column type/);
    expect(() => parseColumns(["a:select:Choice"])).toThrow(/Invalid column type/);
  });
});
