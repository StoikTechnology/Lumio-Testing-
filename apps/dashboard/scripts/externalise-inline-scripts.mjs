// The live sites send a strict Content Security Policy (script-src 'self': no inline scripts). Next's static
// export writes its page data as inline <script> tags, so after `next build` this moves each one into its own
// file under _next/inline/ and loads it in the same place, in the same order. Run: node scripts/externalise-inline-scripts.mjs out
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = process.argv[2] ?? "out";
const inlineDir = join(root, "_next", "inline");
mkdirSync(inlineDir, { recursive: true });

const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith(".html")) pages.push(p);
  }
})(root);

let moved = 0;
for (const page of pages) {
  const html = readFileSync(page, "utf8");
  const depth = relative(root, page).split(sep).length - 1;
  const prefix = depth ? "../".repeat(depth) : "./";
  const out = html.replace(/<script>([\s\S]*?)<\/script>/g, (_, code) => {
    const name = createHash("sha256").update(code).digest("hex").slice(0, 20) + ".js";
    writeFileSync(join(inlineDir, name), code);
    moved += 1;
    return `<script src="${prefix}_next/inline/${name}"></script>`;
  });
  if (/<script>/.test(out)) throw new Error(`inline script left in ${page}`);
  writeFileSync(page, out);
}
console.log(`externalised ${moved} inline scripts in ${pages.length} pages`);
