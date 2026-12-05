import { describe, it, expect } from "vitest";
import { buildReadRequest, parseReadResponse, crc16, scaleValue, unscaleValue, toHex } from "@/lib/modbus";

describe("modbus", () => {
  it("builds a standard 0x04 read frame with CRC", () => {
    // 01 04 00 00 00 01 -> CRC 31 CA (well-known)
    expect(toHex(buildReadRequest(1, 4, 0, 1))).toBe("01 04 00 00 00 01 31 CA");
  });
  it("parses a read response", () => {
    const body = [0x10, 4, 2, 0x13, 0x88];
    const c = crc16(body);
    expect(parseReadResponse(Uint8Array.from([...body, c & 0xff, c >> 8]), 0x10, 4, 1)).toEqual([5000]);
  });
  it("applies factor and offset (temperature)", () => {
    expect(scaleValue(750, 0.1, -50)).toBeCloseTo(25);
    expect(unscaleValue(25, 0.1, -50)).toBe(750);
  });
});
