import { describe, expect, it } from "vitest";
import { buildReadRequest, parseReadResponse } from "@/lib/modbus";
import { HOST_ADDRESS, LAST_MODULE_ADDRESS, MODULE_ADDRESSES, moduleLabel, queryModules, requireQueryModule } from "@/lib/modules";
import { SimulatedTransport } from "@/lib/transport";

describe("BMS modules", () => {
  it("adds an undetected address after automatic detection without duplicates", () => {
    expect(queryModules([0x10, 0x11], [0x2f, 0x11], [])).toEqual([0x10, 0x11, 0x2f]);
  });

  it("keeps removed modules out of queries after a rescan", () => {
    const modules = queryModules([0x10, 0x11, 0x12], [0x2f], [0x11]);
    expect(modules).toEqual([0x10, 0x12, 0x2f]);
    expect(() => requireQueryModule(modules, 0x11)).toThrow("not in the query list");
  });

  it("allows manually re-adding a removed address", () => {
    expect(queryModules([0x10], [0x11], [])).toEqual([0x10, 0x11]);
    expect(() => requireQueryModule([0x10, 0x11], 0x11)).not.toThrow();
  });

  it("allows removing every module and rejects queries on an empty list", () => {
    expect(queryModules([0x10], [], [0x10])).toEqual([]);
    expect(() => requireQueryModule([], 0x10)).toThrow("not in the query list");
  });

  it("keeps manual addresses within 0x10–0x2F", () => {
    expect(queryModules([], [0x0f, 0x10, 0x2f, 0x30], [])).toEqual([0x10, 0x2f]);
  });
  it("covers exactly host 0x10 through last slave pack 0x2F", () => {
    expect(MODULE_ADDRESSES).toHaveLength(32);
    expect(MODULE_ADDRESSES[0]).toBe(0x10);
    expect(MODULE_ADDRESSES[31]).toBe(0x2f);
    expect(HOST_ADDRESS).toBe(0x10);
    expect(LAST_MODULE_ADDRESS).toBe(0x2f);
  });

  it("labels the host and slave packs by their bus position", () => {
    expect(moduleLabel(0x10)).toBe("Module 1 · Host · 0x10");
    expect(moduleLabel(0x11)).toBe("Module 2 · Pack 1 · 0x11");
    expect(moduleLabel(0x2f)).toBe("Module 32 · Pack 31 · 0x2F");
  });

  it("answers a read using the selected module address", async () => {
    const transport = new SimulatedTransport();
    const response = await transport.transact(buildReadRequest(0x11, 4, 0x1000, 1));

    expect(parseReadResponse(response, 0x11, 4, 1)).toHaveLength(1);
    await transport.close();
  });

  it("does not simulate a module outside the discovered demo bus", async () => {
    const transport = new SimulatedTransport();

    await expect(transport.transact(buildReadRequest(0x2f, 4, 0x1000, 1))).rejects.toThrow("No response");
    await transport.close();
  });
});
