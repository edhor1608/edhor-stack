#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const OUT = join(HERE, "skills");

const upstream = JSON.parse(readFileSync(join(HERE, "upstream.json"), "utf8"));

const descriptions = JSON.parse(readFileSync(join(HERE, "skills.json"), "utf8"));

const clone = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? join(HERE, "upstream");

const check = process.argv.includes("--check");

const METADATA = "metadata:\n  harness: [claude, codex, cursor, antigravity]\n  usage: [private, work]\n  system: [mac, linux, windows]";

const CODEX_SIDECAR = "policy:\n  allow_implicit_invocation: false\n";

// animate tells the agent to invoke pick-ui-library, which upstream marks explicit-only
const MADE_MODEL_INVOCABLE = new Set(["pick-ui-library"]);

const INITIAL_RESPONSE = /\n## Initial Response\n[\s\S]*?Do not provide any other information until the user asks a question\.\n/;

const GREETING_LEFTOVER = /Initial Response|Do not provide any other information until/;

const RELATIVE_LINK = /\]\(([^)\s#]+)[^)]*\)/g;

const git = (...args) => execFileSync("git", ["-C", clone, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const show = (path) => execFileSync("git", ["-C", clone, "show", `${upstream.commit}:${path}`], { maxBuffer: 64 * 1024 * 1024 });

if (!existsSync(clone)) throw new Error(`fetch ${upstream.repository} (${upstream.commit}) into ${clone} first`);

git("rev-parse", "--verify", `${upstream.commit}^{commit}`);

function renderSkill(text, name) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);

  if (!match) throw new Error(`${name}/SKILL.md has no frontmatter`);

  const frontmatter = match[1].split("\n");
  const descriptionLine = frontmatter.findIndex((line) => line.startsWith("description:"));

  if (frontmatter.some((line) => line.startsWith("metadata:"))) throw new Error(`${name} already has metadata, merge it by hand`);

  if (descriptionLine === -1) throw new Error(`${name} has no description`);

  frontmatter[descriptionLine] = `description: ${JSON.stringify(descriptions[name])}`;

  if (MADE_MODEL_INVOCABLE.has(name)) {
    const idx = frontmatter.indexOf("disable-model-invocation: true");
    if (idx === -1) throw new Error(`${name} no longer sets disable-model-invocation: true`);
    frontmatter.splice(idx, 1);
  }

  const body = text.slice(match[0].length).replace(INITIAL_RESPONSE, "\n");

  if (GREETING_LEFTOVER.test(body)) throw new Error(`${name} still has a greeting-only block`);

  return `---\n${frontmatter.join("\n")}\n${METADATA}\n---\n${body}`;
}

function renderSkillFiles(name) {
  const paths = git("ls-tree", "-r", "--name-only", upstream.commit, `skills/${name}`).split("\n").filter(Boolean);

  if (!paths.includes(`skills/${name}/SKILL.md`)) throw new Error(`upstream has no skills/${name}/SKILL.md`);

  const rendered = paths.map((path) => {
    const relative = path.slice("skills/".length);
    const bytes = show(path);

    return [relative, relative.endsWith("/SKILL.md") ? Buffer.from(renderSkill(bytes.toString("utf8"), name)) : bytes];
  });

  const skill = rendered.find(([relative]) => relative === `${name}/SKILL.md`)[1].toString("utf8");
  const sidecar = /^disable-model-invocation: true$/m.test(skill) ? [[`${name}/agents/openai.yaml`, Buffer.from(CODEX_SIDECAR)]] : [];

  return [...rendered, [`${name}/LICENSE`, show("LICENSE")], ...sidecar];
}

const files = new Map(Object.keys(descriptions).flatMap(renderSkillFiles));

for (const [path, bytes] of files) {
  const links = path.endsWith(".md") ? [...bytes.toString("utf8").matchAll(RELATIVE_LINK)].map(([, href]) => href) : [];
  const broken = links.filter((href) => !/^[a-z]+:/.test(href) && !files.has(join(dirname(path), href)));

  if (broken.length) throw new Error(`${path} links to ${broken.join(", ")}, which is not built`);
}

const current = new Set(existsSync(OUT) ? readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(OUT.length + 1)) : []);

const stale = [...current].filter((path) => !files.has(path));

const changed = [...files].flatMap(([path, bytes]) => (current.has(path) && readFileSync(join(OUT, path)).equals(bytes) ? [] : [path]));

if (check && (stale.length || changed.length)) {
  console.error(`emil/skills is out of date: ${[...changed, ...stale].join(", ")}. Run node emil/build.mjs.`);
  process.exit(1);
}

if (check) {
  console.log(`emil/skills is up to date with ${upstream.commit.slice(0, 7)}.`);
} else {
  rmSync(OUT, { recursive: true, force: true });

  for (const [path, bytes] of files) {
    mkdirSync(dirname(join(OUT, path)), { recursive: true });
    writeFileSync(join(OUT, path), bytes);
  }

  console.log(`emil ${upstream.commit.slice(0, 7)}: ${Object.keys(descriptions).length} skills, ${files.size} files written to emil/skills`);
}
