import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";

function resolveCanonical(path) {
  const tail = [];
  let current = resolve(path);
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    tail.unshift(basename(current));
    current = parent;
  }
  const base = existsSync(current) ? realpathSync(current) : current;
  return tail.length ? join(base, ...tail) : base;
}

const [destination, option, ...extra] = process.argv.slice(2);
if (!destination || destination.startsWith("-") || (option && option !== "--with-pstack") || extra.length) {
  console.error("Usage: node install.mjs <skills-directory> [--with-pstack]");
  process.exit(1);
}

const root = import.meta.dirname;
const target = resolve(destination);
const canonicalTarget = resolveCanonical(target);
const selected = new Map(
  ["reproduction", "mutation-testing", "validate-review-comments", "finding", "friction"]
    .map(name => [name, join(root, name)]),
);

if (option === "--with-pstack") {
  const built = join(root, "pstack", "skills");
  if (!existsSync(join(built, "poteto-mode", "LICENSE"))) {
    throw new Error("Build pstack and run its --check first.");
  }
  execFileSync(process.execPath, [join(root, "pstack", "build.mjs"), "--check"], { stdio: "inherit" });
  for (const entry of readdirSync(built, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    if (!entry.isDirectory()) continue;
    if (selected.has(entry.name)) throw new Error(`Duplicate skill: ${entry.name}`);
    selected.set(entry.name, join(built, entry.name));
  }
}

for (const [name, source] of selected) {
  if (!existsSync(join(source, "SKILL.md"))) throw new Error(`Missing SKILL.md in ${source}`);
  const canonicalSource = realpathSync(source);
  const dest = join(canonicalTarget, name);
  if (lstatSync(dest, { throwIfNoEntry: false })) throw new Error(`Already installed: ${dest}`);
  if (canonicalTarget === canonicalSource || canonicalTarget.startsWith(canonicalSource + sep)) {
    throw new Error("Choose a destination outside the source skill.");
  }
}

mkdirSync(target, { recursive: true });
for (const [name, source] of selected) {
  const dest = join(target, name);
  mkdirSync(dest);
  for (const entry of readdirSync(source)) {
    cpSync(join(source, entry), join(dest, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
      filter: path => !["node_modules", ".DS_Store"].includes(basename(path)),
    });
  }
}
console.log(`Installed ${selected.size} skills in ${target}`);
