import { describe, expect, it } from "vitest";
import { parseColumns } from "./data-tables.js";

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
