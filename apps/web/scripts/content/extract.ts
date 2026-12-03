/**
 * Customer-facing copy: inventory + punctuation lint.
 *
 *   npx tsx scripts/content/extract.ts            → prints every visible string as JSON lines
 *   npx tsx scripts/content/extract.ts --lint     → exits 1 if any customer copy contains a dash or hyphen
 *
 * "Visible" means: JSX text, string props that render (label, title, placeholder, aria-label, alt, …),
 * strings inside JSX expressions, and prose properties in data files (title, body, desc, label, …).
 * Code-only strings (classNames, ids, keys, routes, CSS) are ignored.
 */
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const REPO = resolve(ROOT, '../..');
const SRC = join(ROOT, 'src');

/** Staff-only code: copy there is internal, not customer-facing. */
const STAFF_ONLY = [/src\/components\/console\//, /src\/integrations\//, /src\/types\//, /api\.gen\.ts$/];
/** Integration files whose thrown error messages are shown to customers (only the messages are scanned). */
const CUSTOMER_ERRORS = [/src\/integrations\/lumio\/client\.ts$/];

const VISIBLE_ATTRS = new Set([
  'label', 'title', 'placeholder', 'aria-label', 'alt', 'sub', 'subtitle', 'desc', 'description', 'hint', 'help', 'helper',
  'message', 'heading', 'caption', 'text', 'tooltip', 'note', 'cta', 'emptyText', 'error', 'badge', 'eyebrow', 'lead',
  'thinkingLabel', 'body', 'prefix', 'suffix', 'unit', 'confirmLabel', 'actionLabel',
]);
const CODE_ATTRS = new Set(['className', 'id', 'key', 'style', 'href', 'to', 'type', 'name', 'target', 'src', 'role', 'inputMode',
  'autoComplete', 'htmlFor', 'rel', 'icon', 'variant', 'size', 'mode', 'as', 'pattern', 'accept', 'value', 'defaultValue', 'method']);
const PROSE_KEYS = /^(title|label|body|desc|description|sub|subtitle|short|text|hint|help|helper|placeholder|message|headline|heading|note|notes|cta|caption|tooltip|summary|detail|details|explain|explanation|why|what|reason|reasons|tip|tips|question|answer|warning|disclaimer|lead|intro|thinking|eyebrow|badge|tag|example|empty|error|success|longTitle|plain|line|lines|bullets|points|items|steps|declaration|declarations|copy|blurb|pitch|meaning|status|statusLabel)$/i;

export interface Copy { file: string; line: number; kind: string; text: string }

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|json)$/.test(f) && !/\.d\.ts$/.test(f)) out.push(p);
  }
  return out;
}

const looksLikeCopy = (s: string) => /[A-Za-z]{2,}/.test(s) && (/\s/.test(s) || /^[A-Z][a-z]/.test(s)) && !/^[a-z0-9_.:/#-]+$/.test(s) && !/^(var\(|calc\(|rgba?\(|#[0-9a-f]{3,8}$|https?:)/i.test(s);

function propName(n: ts.Node | undefined): string | null {
  if (!n) return null;
  if (ts.isPropertyAssignment(n)) {
    const k = n.name;
    return ts.isIdentifier(k) || ts.isStringLiteral(k) ? k.text : null;
  }
  return null;
}

function scanTs(file: string, out: Copy[]): void {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rel = relative(REPO, file);
  const isData = /src\/(data|constants)\//.test(file);
  const push = (node: ts.Node, kind: string, text: string) => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t && looksLikeCopy(t)) out.push({ file: rel, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, kind, text: t });
  };
  const inJsx = (n: ts.Node): string | null => {
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (ts.isJsxAttribute(p)) { const nm = p.name.getText(); return CODE_ATTRS.has(nm) || nm.startsWith('data-') || nm.startsWith('on') ? null : VISIBLE_ATTRS.has(nm) ? `attr:${nm}` : 'attr'; }
      if (ts.isJsxExpression(p)) return 'jsx-expr';
      if (ts.isCallExpression(p) && /\b(classNames?|clsx|cn|querySelector|getElementById|matchMedia|addEventListener|fetch|startsWith|includes|replace|split|test|match)\b/.test(p.expression.getText())) return null;
      if (ts.isFunctionLike(p) && !ts.isArrowFunction(p)) break;
    }
    return null;
  };
  const visit = (n: ts.Node) => {
    if (ts.isJsxText(n)) push(n, 'jsx-text', n.getText());
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      if (ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent) || ts.isLiteralTypeNode(n.parent)) return;
      const key = propName(n.parent);
      if (key && PROSE_KEYS.test(key)) push(n, `prop:${key}`, n.text);
      else if (ts.isPropertyAssignment(n.parent) && n.parent.name === n) { /* object key */ }
      else {
        const j = inJsx(n);
        if (j) push(n, j, n.text);
        else if ((isData || ts.isArrayLiteralExpression(n.parent) || ts.isConditionalExpression(n.parent) || ts.isReturnStatement(n.parent) || ts.isBinaryExpression(n.parent)) && /[a-z] [a-z]/i.test(n.text)) push(n, 'string', n.text);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

function scanJson(file: string, out: Copy[]): void {
  const rel = relative(REPO, file);
  const lines = readFileSync(file, 'utf8').split('\n');
  const data: unknown = JSON.parse(lines.join('\n'));
  const lineOf = (s: string) => Math.max(1, lines.findIndex(l => l.includes(JSON.stringify(s).slice(1, 30))) + 1);
  const visit = (v: unknown, key: string) => {
    if (typeof v === 'string') { if (PROSE_KEYS.test(key) || /[a-z] [a-z].* /i.test(v)) { if (looksLikeCopy(v)) out.push({ file: rel, line: lineOf(v), kind: `json:${key}`, text: v }); } }
    else if (Array.isArray(v)) v.forEach(x => visit(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, k);
  };
  visit(data, '');
}

export function collect(): Copy[] {
  const out: Copy[] = [];
  for (const f of walk(SRC)) {
    if (CUSTOMER_ERRORS.some(r => r.test(f))) { scanErrors(f, out); continue; }
    if (STAFF_ONLY.some(r => r.test(f))) continue;
    if (f.endsWith('.json')) scanJson(f, out); else scanTs(f, out);
  }
  const ref = join(REPO, 'contracts/reference-data');
  for (const f of readdirSync(ref)) if (f.endsWith('.json') && f !== 'assessment.json') scanJson(join(ref, f), out);
  scanLabelMaps(join(ref, 'assessment.json'), out);
  return out;
}

/** `new ApiError("…")` / `new Error("…")` messages: the only customer-visible strings in API client code. */
function scanErrors(file: string, out: Copy[]): void {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const rel = relative(ROOT, file);
  const visit = (n: ts.Node): void => {
    if (ts.isNewExpression(n) && /^(ApiError|Error)$/.test(n.expression.getText(sf))) {
      const a = n.arguments?.[0];
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) {
        out.push({ file: rel, line: sf.getLineAndCharacterOfPosition(a.getStart()).line + 1, kind: 'error', text: a.text });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

/** assessment.json is mostly numbers; its `*Labels` maps are shown to customers (Final summary, matches). */
function scanLabelMaps(file: string, out: Copy[]): void {
  const rel = relative(REPO, file);
  const lines = readFileSync(file, 'utf8').split('\n');
  const data = JSON.parse(lines.join('\n')) as Record<string, unknown>;
  for (const [k, v] of Object.entries(data)) {
    if (!/labels?$/i.test(k) || !v || typeof v !== 'object') continue;
    for (const text of Object.values(v as Record<string, unknown>)) {
      if (typeof text !== 'string') continue;
      const line = Math.max(1, lines.findIndex(l => l.includes(JSON.stringify(text))) + 1);
      out.push({ file: rel, line, kind: `json:${k}`, text });
    }
  }
}

/** Dashes of any kind in prose. Hyphens between letters count; minus signs in numbers and code tokens don't. */
const DASH = /[‐-―−]|\s-\s|[A-Za-z]-[A-Za-z]|^-\s/;
/** Proper nouns that are spelled with a hyphen by their owners (keep in sync with docs/CONTENT_STYLE.md). */
const ALLOWED = [/Mercedes-Benz/g, /Rolls-Royce/g, /Harley-Davidson/g, /Aston Martin/g, /e\.g\./g, /Coca-Cola/g];

export function dashFindings(items: Copy[]): Copy[] {
  return items.filter(c => { let t = c.text; for (const a of ALLOWED) t = t.replace(a, ''); return DASH.test(t); });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const items = collect();
  if (process.argv.includes('--lint')) {
    const bad = dashFindings(items);
    for (const b of bad) console.log(`${b.file}:${b.line}  ${b.text}`);
    console.log(bad.length ? `\n✖ ${bad.length} customer strings contain a dash or hyphen (see docs/CONTENT_STYLE.md)` : `✓ ${items.length} customer strings, no dashes or hyphens`);
    process.exit(bad.length ? 1 : 0);
  } else for (const c of items) console.log(JSON.stringify(c));
}
