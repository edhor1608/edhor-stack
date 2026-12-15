#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const OUT = join(HERE, "skills");

const OVERRIDES = join(HERE, "overrides");
const ADDITIONS = join(HERE, "additions");

const upstream = JSON.parse(readFileSync(join(HERE, "upstream.json"), "utf8"));

const edits = parseEdits(readFileSync(join(HERE, "edits.md"), "utf8"));

const checkOnly = process.argv.includes("--check");

const pluginsCheckout = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? join(HERE, "plugins");

const SKILLS_KEPT_IN_STANDALONE = ["unslop"];

const FILES_WITHOUT_T3_EQUIVALENT = ["skills/poteto-mode/scripts/worktree-audit.sh"];

const UPSTREAM_PROSE = /^poteto-help\/(guide\/|README\.md$)/;

const METADATA = "metadata:\n  harness: [claude, codex, cursor, antigravity]\n  usage: [private, work]\n  system: [mac, linux, windows]";

const CODEX_SIDECAR = "policy:\n  allow_implicit_invocation: false\n";

const LINK = /\]\(([^)\s]+)\)/g;

const CURSOR_LEFTOVERS = [
  /~\/\.cursor\//,
  /\.cursor\/(skills|rules|plugins|projects|worktrees)/,
  /\.cursor-plugin/,
  /pstack-models\.mdc/,
  /subagent_type/,
  /generalPurpose/,
  /readonly: (true|false)/,
  /environment: "(cloud|local)"/,
  /cloud_base_branch/,
  /run_in_background/,
  /`Task`|\bTask (tool|subagent|call|spawn|schema)|Task `model`/,
  /AskQuestion/,
  /agent-transcripts/,
  /cursor-team-kit/,
  /create-skill/,
  /\/loop\b/,
  /\/visualize\b/,
  /^is_background:/,
  /[Cc]loud[- ](agent|VM|lane|spawn)/,
  /Project worker/,
  /readonly strips/,
  /Custom Mode/,
  /Cursor/,
  /update_state|SendToUser|secret-request|webhook routine|\bRoutines\b|\[routine\]/,
];

const GROK_ROUTING = "`cursor` for `grok-*`";

const MODEL_LEFTOVERS = [/grok/i, /\bComposer\b|composer-/, /(?<![\w-])auto(?![\w-])/i, /-(?:low|medium|high|xhigh|max)-fast\b/];

const toPosix = (path) => path.split("\\").join("/");

function parseEdits(text) {
  const parsed = [];
  let files = [];
  let block = null;

  for (const [index, line] of text.split("\n").entries()) {
    if (block === null) {
      if (line.startsWith("## ")) files = line.slice(3).split(",").map((file) => file.trim());
      else if (line === "<<<") block = { files, from: [], to: null, line: index + 1 };
    } else if (line === "===" && block.to === null) block.to = [];
    else if (line === ">>>") {
      if (block.to === null) throw new Error(`edits.md:${block.line} has no === separator`);

      parsed.push({ files: block.files, from: block.from.join("\n"), to: block.to.join("\n"), line: block.line });
      block = null;
    } else (block.to ?? block.from).push(line);
  }

  if (block !== null) throw new Error(`edits.md:${block.line} is not closed with >>>`);

  if (parsed.length === 0) throw new Error("edits.md has no edits");

  return parsed;
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];

    const path = join(dir, name);

    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function vendorUpstream(dir) {
  const sha = execFileSync("git", ["-C", pluginsCheckout, "rev-parse", `${upstream.commit}^{commit}`], { encoding: "utf8" }).trim();

  if (sha !== upstream.commit) throw new Error(`upstream.json pins ${upstream.commit}, ${pluginsCheckout} resolves it to ${sha}`);

  const paths = ["pstack/skills", "pstack/agents", "pstack/docs/guide", "pstack/README.md", "pstack/LICENSE", "pstack/plugin.json"];
  const archive = execFileSync("git", ["-C", pluginsCheckout, "archive", sha, ...paths], { maxBuffer: 256 * 1024 * 1024 });

  execFileSync("tar", ["-x", "--strip-components=1", "-C", dir], { input: archive });

  const { version } = JSON.parse(readFileSync(join(dir, "plugin.json"), "utf8"));

  if (version !== upstream.version) throw new Error(`upstream.json says ${upstream.version}, commit ${sha} ships ${version}`);

  checkOverrides(dir);
  addT3Files(dir);
}

// Runs on the bare upstream tree, so an override can only ever replace an upstream file.
function checkOverrides(vendor) {
  for (const override of existsSync(OVERRIDES) ? walk(OVERRIDES) : []) {
    const vendorPath = relative(OVERRIDES, override);
    const source = toPosix(relative(HERE, override));

    if (existsSync(join(ADDITIONS, vendorPath))) throw new Error(`${source} replaces a file from additions/, edit that file instead`);

    if (!existsSync(join(vendor, vendorPath))) throw new Error(`${source} replaces no upstream file`);
  }
}

// T3-only skills and playbooks join the upstream tree, so edits, sync metadata, link checks and the leftover scan treat them like upstream files.
function addT3Files(vendor) {
  if (!existsSync(ADDITIONS)) return;

  for (const addition of walk(ADDITIONS)) {
    const vendorPath = toPosix(relative(ADDITIONS, addition));
    const source = toPosix(relative(HERE, addition));
    const target = join(vendor, vendorPath);

    if (/(^|\/)agents\/openai\.yaml$/.test(vendorPath)) throw new Error(`${source}: the build writes agents/openai.yaml from disable-model-invocation, delete this file`);

    if (outputPath(vendorPath) === undefined || SKILLS_KEPT_IN_STANDALONE.includes(skillOf(vendorPath))) throw new Error(`${source} is never built: additions/ takes files under skills/, agents/, or docs/guide/, and none for ${SKILLS_KEPT_IN_STANDALONE.join(", ")}`);

    if (existsSync(target)) throw new Error(`${source} collides with an upstream file, move it to overrides/`);

    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(addition, target);
  }
}

function skillOf(vendorPath) {
  const [top, name] = vendorPath.split("/");

  return top === "skills" ? name : undefined;
}

function outputPath(vendorPath) {
  const [top, ...rest] = vendorPath.split("/");

  if (FILES_WITHOUT_T3_EQUIVALENT.includes(vendorPath)) return;

  if (top === "skills") return rest.join("/");

  if (top === "agents") return posix.join("poteto-mode", "agents", ...rest);

  if (top === "docs" && rest[0] === "guide") return posix.join("poteto-help", "guide", ...rest.slice(1));

  if (vendorPath === "README.md") return "poteto-help/README.md";

  if (vendorPath === "LICENSE") return "poteto-mode/LICENSE";
}

function rewriteLinks(vendor, vendorPath, text) {
  const githubBase = `${upstream.repository}/{kind}/${upstream.commit}/${upstream.path}`;

  return text.replace(LINK, (link, href) => {
    const target = href.replace(/[#?].*/, "");

    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || !/[./]/.test(target)) return link;

    const resolved = posix.normalize(posix.join(posix.dirname(vendorPath), target)).replace(/\/$/, "");

    if (resolved.startsWith("..")) return link;

    const suffix = href.slice(href.search(/[#?]|$/));
    const skill = skillOf(resolved);
    const mapped = skill && SKILLS_KEPT_IN_STANDALONE.includes(skill) ? resolved.slice("skills/".length) : outputPath(resolved);

    if (mapped !== undefined) return `](${posix.relative(posix.dirname(outputPath(vendorPath)), mapped) || "."}${suffix})`;

    const isDir = target.endsWith("/") || statSync(join(vendor, resolved), { throwIfNoEntry: false })?.isDirectory();

    return `](${githubBase.replace("{kind}", isDir ? "tree" : "blob")}/${resolved}${suffix})`;
  });
}

function withSyncMetadata(text, vendorPath) {
  const frontmatter = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1];

  if (frontmatter === undefined) throw new Error(`${vendorPath} has no frontmatter for the sync metadata`);

  const folder = vendorPath.split("/")[1];

  if (!new RegExp(`^name: *["']?${folder}["']? *$`, "m").test(frontmatter)) throw new Error(`${vendorPath} has a name other than its folder ${folder}`);

  if (/^metadata:/m.test(frontmatter)) throw new Error(`${vendorPath} already has metadata, merge it by hand`);

  return text.replace(/^---\n([\s\S]*?)\n---\n/, (_, matched) => `---\n${matched}\n${METADATA}\n---\n`);
}

function applyEdits(vendorPath, text, hits) {
  let count = 0;

  for (const [index, edit] of edits.entries()) {
    if (!edit.files.includes("*") && !edit.files.includes(vendorPath)) continue;

    const from = edit.to === "" && text.includes(`${edit.from}\n`) ? `${edit.from}\n` : edit.from;
    const occurrences = text.split(from).length - 1;

    if (occurrences === 0) continue;

    (hits[index] ??= new Set()).add(vendorPath);
    count += occurrences;
    text = text.split(from).join(edit.to);
  }

  return { text, count };
}

function renderFile(vendor, vendorPath, state) {
  const target = outputPath(vendorPath);
  const source = join(vendor, vendorPath);
  const override = join(OVERRIDES, vendorPath);
  const executable = (statSync(source).mode & 0o111) !== 0;
  const isText = /\.(md|mjs|ts|sh|tsv)$/.test(vendorPath);
  let text = isText ? readFileSync(source, "utf8") : readFileSync(source);

  if (isText && existsSync(override)) {
    state.overridesUsed.add(override);
    text = readFileSync(override, "utf8");
  } else if (isText) {
    const edited = applyEdits(vendorPath, text, state.hits);

    text = edited.text;
    state.replacements += edited.count;
  }

  if (vendorPath.endsWith(".md")) text = rewriteLinks(vendor, vendorPath, text.toString("utf8"));

  if (isText && /^skills\/[^/]+\/SKILL\.md$/.test(vendorPath)) {
    text = withSyncMetadata(text, vendorPath);

    if (/^disable-model-invocation: true$/m.test(text)) state.sidecars.set(posix.join(posix.dirname(target), "agents", "openai.yaml"), { bytes: Buffer.from(CODEX_SIDECAR), executable: false });
  }

  return { target, bytes: Buffer.from(text), executable };
}

function render(vendor) {
  const sources = [...walk(join(vendor, "skills")), ...walk(join(vendor, "agents")), ...walk(join(vendor, "docs", "guide")), join(vendor, "README.md"), join(vendor, "LICENSE")].flatMap((path) => {
    const vendorPath = toPosix(relative(vendor, path));

    return !SKILLS_KEPT_IN_STANDALONE.includes(skillOf(vendorPath)) && outputPath(vendorPath) !== undefined ? [vendorPath] : [];
  });

  const overrides = existsSync(OVERRIDES) ? walk(OVERRIDES) : [];
  const state = { hits: {}, overridesUsed: new Set(), sidecars: new Map(), replacements: 0 };
  const files = new Map();

  for (const vendorPath of sources) {
    const { target, bytes, executable } = renderFile(vendor, vendorPath, state);

    files.set(target, { bytes, executable });
  }

  for (const [path, sidecar] of state.sidecars) {
    if (files.has(path)) throw new Error(`${path} ships upstream, merge the Codex policy into it by hand`);

    files.set(path, sidecar);
  }

  const problems = [
    ...edits.flatMap((edit, index) => {
      const missed = edit.files.includes("*") ? (state.hits[index] ? [] : ["*"]) : edit.files.filter((file) => !state.hits[index]?.has(file));

      return missed.length === 0 ? [] : [`edits.md:${edit.line} matched nothing in ${missed.join(", ")}: ${JSON.stringify(edit.from.slice(0, 80))}`];
    }),
    ...overrides.filter((override) => !state.overridesUsed.has(override)).map((override) => `${toPosix(relative(HERE, override))} replaces a file the build leaves out`),
    ...lint(files),
  ];

  if (problems.length > 0) throw new Error(problems.map((problem) => `FAIL ${problem}`).join("\n"));

  return { files, replacements: state.replacements };
}

function lint(files) {
  const problems = [];
  const built = (path) => files.has(path) || [...files.keys()].some((key) => key.startsWith(`${path}/`));

  for (const [target, { bytes }] of files) {
    if (!target.endsWith(".md")) continue;

    const text = bytes.toString("utf8");

    for (const [number, line] of text.split("\n").entries()) {
      const leftover = UPSTREAM_PROSE.test(target) ? undefined : CURSOR_LEFTOVERS.find((pattern) => pattern.test(line));

      if (leftover) problems.push(`${target}:${number + 1} still says ${leftover} in: ${line.trim().slice(0, 120)}`);

      const model = MODEL_LEFTOVERS.find((pattern) => pattern.test(line.replace(GROK_ROUTING, "")));

      if (model) problems.push(`${target}:${number + 1} names Grok, Composer, the auto alias, or a fast slug (${model}): ${line.trim().slice(0, 120)}`);
    }

    for (const [, href] of text.matchAll(LINK)) {
      const path = href.replace(/[#?].*/, "");

      if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path) || !/[./]/.test(path)) continue;

      const resolved = posix.normalize(posix.join(posix.dirname(target), path)).replace(/\/$/, "");

      if (!SKILLS_KEPT_IN_STANDALONE.includes(resolved.split("/")[0]) && !built(resolved)) problems.push(`${target} links to ${href}, which is not built`);
    }
  }

  return problems;
}

function check(files) {
  const onDisk = new Map(existsSync(OUT) ? walk(OUT).map((path) => [toPosix(relative(OUT, path)), path]) : []);

  const drifted = [...new Set([...files.keys(), ...onDisk.keys()])].sort().filter((path) => {
    const want = files.get(path);
    const have = onDisk.get(path);

    return !want || !have || !want.bytes.equals(readFileSync(have)) || want.executable !== ((statSync(have).mode & 0o111) !== 0);
  });

  if (drifted.length > 0) throw new Error(`pstack/skills/${drifted.join("\npstack/skills/")}\npstack/skills is out of date. Move the old output aside and rebuild.`);

  console.log(`pstack/skills is up to date with pstack ${upstream.version}.`);
}

// These test files import npm packages (commander, fast-check) that the build does not install.
const TESTS_NEEDING_NPM_INSTALL = [
  "poteto-mode/scripts/watch-pr/cli.test.ts",
  "statechart/scripts/test/differential.test.ts",
  "statechart/scripts/test/lean-attribute.test.ts",
  "statechart/scripts/test/lean-render.test.ts",
];

function test(files) {
  const missing = TESTS_NEEDING_NPM_INSTALL.filter((path) => !files.has(path));

  if (missing.length > 0) throw new Error(`TESTS_NEEDING_NPM_INSTALL names files upstream no longer ships: ${missing.join(", ")}`);

  const testsUnder = (dir) => [...files.keys()].filter((path) => path.startsWith(`${dir}/`) && /\.test\.(ts|mjs)$/.test(path) && !TESTS_NEEDING_NPM_INSTALL.includes(path)).map((path) => relative(join(OUT, dir), join(OUT, path)));

  // The statechart launcher test resolves a relative symlink from the temp dir, which breaks while macOS's TMPDIR sits behind the /var symlink.
  const env = { ...process.env, TMPDIR: realpathSync(tmpdir()) };

  const runs = [
    { cwd: join(OUT, "statechart", "scripts"), command: process.execPath, args: ["--disable-warning=ExperimentalWarning", "--test", ...testsUnder("statechart/scripts")] },
    { cwd: join(OUT, "poteto-mode", "scripts"), command: "bun", args: ["test", "--no-install", ...testsUnder("poteto-mode/scripts").map((path) => `./${path}`)] },
  ];

  for (const { cwd, command, args } of runs) {
    const result = spawnSync(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });

    if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed in ${toPosix(relative(HERE, cwd))}:\n${result.stdout}${result.stderr}`);
  }

  return runs.length;
}

let vendor;

try {
  vendor = mkdtempSync(join(tmpdir(), "pstack-vendor-"));
  vendorUpstream(vendor);

  const { files, replacements } = render(vendor);

  if (checkOnly) {
    check(files);
  } else {
    if (existsSync(OUT)) throw new Error("pstack/skills already exists. Use --check or move it aside before rebuilding.");
    mkdirSync(OUT);

    for (const [path, { bytes, executable }] of files) {
      mkdirSync(dirname(join(OUT, path)), { recursive: true });
      writeFileSync(join(OUT, path), bytes);
      chmodSync(join(OUT, path), executable ? 0o755 : 0o644);
    }

    const suites = process.argv.includes("--test") ? test(files) : 0;
    const skills = [...files.keys()].filter((path) => /^[^/]+\/SKILL\.md$/.test(path)).length;

    console.log(`pstack ${upstream.version}: ${skills} skills, ${files.size} files, ${edits.length} edits (${replacements} replacements), ${suites} upstream test groups run, written to pstack/skills`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (vendor) rmSync(vendor, { recursive: true, force: true });
}
