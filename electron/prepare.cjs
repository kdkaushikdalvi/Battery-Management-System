// Copies the web build (../.output from `vite build`) into ./dist, the layout main.cjs serves:
//   dist/client  static assets      dist/server  SSR fetch handler (index.mjs)
const fs = require("node:fs");
const path = require("node:path");

const OUTPUT = path.join(__dirname, "..", ".output");
const DIST = path.join(__dirname, "dist");
const SKIP = new Set(["_headers", "wrangler.json"]); // Cloudflare-only files

if (!fs.existsSync(path.join(OUTPUT, "server", "index.mjs"))) {
  console.error("Missing ../.output/server/index.mjs — run `npm run build` in the project root first.");
  process.exit(1);
}

fs.rmSync(DIST, { recursive: true, force: true });
const filter = (src) => !SKIP.has(path.basename(src));
fs.cpSync(path.join(OUTPUT, "public"), path.join(DIST, "client"), { recursive: true, filter });
fs.cpSync(path.join(OUTPUT, "server"), path.join(DIST, "server"), { recursive: true, filter });
console.log(`Prepared ${path.relative(process.cwd(), DIST) || "dist"}`);
