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

function usage() {
  console.error(
    "Usage: node install.mjs <skills-directory> [--only <skill1,skill2>] [--with-pstack] [--with-emil] [--all]",
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const destination = args[0];
if (!destination || destination.startsWith("-")) usage();

let withPstack = false;
let withEmil = false;
let onlyNames = null;

for (let i = 1; i < args.length; i += 1) {
  const flag = args[i];
  if (flag === "--with-pstack") {
    withPstack = true;
  } else if (flag === "--with-emil") {
    withEmil = true;
  } else if (flag === "--all") {
    withPstack = true;
    withEmil = true;
  } else if (flag === "--only") {
    const raw = args[i + 1];
    if (!raw || raw.startsWith("-")) usage();
    onlyNames = raw.split(",").map(s => s.trim()).filter(Boolean);
    if (onlyNames.length === 0) usage();
    i += 1;
  } else {
    usage();
  }
}

const root = import.meta.dirname;
const skillsRoot = join(root, "skills");
const target = resolve(destination);
const canonicalTarget = resolveCanonical(target);

const availableStandalone = readdirSync(skillsRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && existsSync(join(skillsRoot, entry.name, "SKILL.md")))
  .map(entry => entry.name)
  .sort();

const standaloneNames = onlyNames ?? availableStandalone;
for (const name of standaloneNames) {
  if (!availableStandalone.includes(name)) {
    throw new Error(`Unknown standalone skill: ${name}. Available: ${availableStandalone.join(", ")}`);
  }
}

const selected = new Map(standaloneNames.map(name => [name, join(skillsRoot, name)]));

function addBuiltGroup({ label, dir, sentinel, buildScript }) {
  if (!existsSync(join(dir, sentinel))) {
    throw new Error(`Build ${label} and run its --check first.`);
  }
  execFileSync(process.execPath, [buildScript, "--check"], { stdio: "inherit" });
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || !entry.isDirectory()) continue;
    if (selected.has(entry.name)) throw new Error(`Duplicate skill: ${entry.name}`);
    selected.set(entry.name, join(dir, entry.name));
  }
}

if (withPstack) {
  addBuiltGroup({
    label: "pstack",
    dir: join(root, "pstack", "skills"),
    sentinel: join("poteto-mode", "LICENSE"),
    buildScript: join(root, "pstack", "build.mjs"),
  });
}

if (withEmil) {
  addBuiltGroup({
    label: "emil",
    dir: join(root, "emil", "skills"),
    sentinel: join("animate", "LICENSE"),
    buildScript: join(root, "emil", "build.mjs"),
  });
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
const IGNORED = new Set(["node_modules", ".DS_Store", "__pycache__"]);
for (const [name, source] of selected) {
  const dest = join(target, name);
  mkdirSync(dest);
  for (const entry of readdirSync(source)) {
    cpSync(join(source, entry), join(dest, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
      filter: path => !IGNORED.has(basename(path)) && !path.endsWith(".pyc"),
    });
  }
}
console.log(`Installed ${selected.size} skills in ${target}`);
