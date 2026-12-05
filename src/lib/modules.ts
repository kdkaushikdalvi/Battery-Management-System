export const HOST_ADDRESS = 0x10;
export const LAST_MODULE_ADDRESS = 0x2f;

/** All addresses that may contain a host or slave pack on the JBD bus. */
export const MODULE_ADDRESSES = Array.from(
  { length: LAST_MODULE_ADDRESS - HOST_ADDRESS + 1 },
  (_, i) => HOST_ADDRESS + i,
);

export function formatModuleAddress(address: number): string {
  return `0x${address.toString(16).toUpperCase().padStart(2, "0")}`;
}

export function moduleLabel(address: number): string {
  const moduleNumber = address - HOST_ADDRESS + 1;
  const role = address === HOST_ADDRESS ? "Host" : `Pack ${moduleNumber - 1}`;
  return `Module ${moduleNumber} · ${role} · ${formatModuleAddress(address)}`;
}

/** Manual additions and exclusions survive rescans within the current connection. */
export function queryModules(detected: number[], added: number[], removed: number[]): number[] {
  return [...new Set([...detected, ...added])]
    .filter((address) => MODULE_ADDRESSES.includes(address) && !removed.includes(address))
    .sort((a, b) => a - b);
}

export function requireQueryModule(modules: number[], address: number): void {
  if (!modules.includes(address)) throw new Error(`Module ${formatModuleAddress(address)} is not in the query list`);
}
