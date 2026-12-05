import { afterEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();
vi.mock("../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../lib/api.js")>("../lib/api.js");
  return { ...actual, apiFetch: (...args: unknown[]) => apiFetch(...args) };
});

const { addRow, listRows, parseColumns, updateRow } = await import("./data-tables.js");

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

const table = {
  id: "tbl1",
  project_id: "p1",
  name: "Products",
  columns: [
    { key: "name", label: "Name", type: "text" },
    { key: "type", label: "Type", type: "text" },
  ],
  visible_columns: null,
  status_options: null,
  status: "active",
  created_at: "",
  updated_at: "",
};

function route(rows: unknown[] = []) {
  return (path: string) => {
    if (path === "/data-tables/tbl1") return json(table);
    if (path.startsWith("/data-tables/tbl1/rows")) return json({ rows, id: "r1", status: null, data: {}, table_id: "tbl1" });
    throw new Error("unexpected " + path);
  };
}

function rowRequests() {
  return apiFetch.mock.calls.filter(([path]) => String(path).startsWith("/data-tables/tbl1/rows"));
}

describe("rows list query string", () => {
  afterEach(() => {
    apiFetch.mockReset();
    vi.restoreAllMocks();
    process.exitCode = 0;
  });

  async function requestedPath(options: Parameters<typeof listRows>[1]): Promise<string> {
    vi.spyOn(console, "log").mockImplementation(() => {});
    apiFetch.mockImplementation(route());
    await listRows("tbl1", options);
    return String(rowRequests()[0][0]);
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

  it("maps a declared --column to _data.<key>", async () => {
    expect(await requestedPath({ column: "type", value: "hs-wordwiz-jumbo-pb" })).toBe(
      "/data-tables/tbl1/rows?column=_data.type&value=hs-wordwiz-jumbo-pb",
    );
  });

  it("keeps --column status bare", async () => {
    expect(await requestedPath({ column: "status", value: "" })).toBe(
      "/data-tables/tbl1/rows?column=status&value=",
    );
  });
});

describe("rows add/update cell keys", () => {
  afterEach(() => {
    apiFetch.mockReset();
    vi.restoreAllMocks();
    process.exitCode = 0;
  });

  async function sentData(run: () => Promise<void>): Promise<Record<string, string>> {
    vi.spyOn(console, "log").mockImplementation(() => {});
    apiFetch.mockImplementation((path: string) => {
      if (path === "/data-tables/tbl1") return json(table);
      return json({ id: "r1", table_id: "tbl1", status: null, data: {} });
    });
    await run();
    const write = apiFetch.mock.calls.find(([, init]) => init?.method === "POST" || init?.method === "PATCH");
    return JSON.parse(String(write?.[1]?.body)).data;
  }

  it("sends declared --cell keys as _data.<key>", async () => {
    expect(await sentData(() => addRow("tbl1", { cell: ["name=Hi", "type=Jumbo"] }))).toEqual({
      "_data.name": "Hi",
      "_data.type": "Jumbo",
    });
  });

  it("leaves an explicit _data.<key> unchanged", async () => {
    expect(await sentData(() => updateRow("tbl1", "r1", { cell: ["_data.name=Hi"] }))).toEqual({
      "_data.name": "Hi",
    });
  });

  it("keeps an undeclared physical name such as priority bare", async () => {
    expect(await sentData(() => addRow("tbl1", { cell: ["priority=3"] }))).toEqual({ priority: "3" });
  });

  it("keeps --status bare alongside mapped cells", async () => {
    expect(
      await sentData(() => addRow("tbl1", { cell: ["name=Hi"], status: "draft" })),
    ).toEqual({ "_data.name": "Hi", status: "draft" });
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
