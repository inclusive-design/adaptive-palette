/*
 * Build the desktop bundle for whichever platform this is running on, or, with `--windows`,
 * the Windows bundle on macOS.
 *
 * The result is one zip in `dist-desktop`, holding a Node runtime, the launcher, and the
 * built app. There is no installer: the whole point is that deleting the folder is a
 * complete uninstall, so nothing may be written outside it.
 *
 * This ships a Node binary as a plain file and runs the launcher from an entry script,
 * rather than injecting a single-executable-application blob into the binary
 * (`node --experimental-sea-config` + `postject`). Two problems rule the SEA route out:
 *
 * 1. A SEA main script may only `require()` Node builtins -- `launcher/main.cjs`
 *    requiring `./serve.cjs`, a plain project file, fails at runtime with
 *    `ERR_UNKNOWN_BUILTIN_MODULE` even when the blob injects cleanly. Making it work
 *    would mean bundling `launcher/` into one file before every package, for a feature
 *    (a single physical file) this project has no other use for.
 * 2. On this project's development machine, the default (Homebrew) Node binary carries
 *    no `NODE_SEA_FUSE` sentinel at all -- postject has nothing to find -- and is
 *    dynamically linked against Homebrew's own library tree, so even a copy of it is not
 *    portable to another machine. An official Node.js build (e.g. what `actions/setup-node`
 *    installs in CI) has neither problem, but problem 1 still stands regardless of which
 *    Node built the bundle.
 *
 * Shipping the binary and the launcher as plain files has no dependency on either
 * issue and is what was actually verified end to end (see docs/devDoc/Deployment.md).
 *
 * The macOS path downloads both official builds for Apple Silicon and Intel core, and
 * merges them with `lipo`. A Windows build on Windows ships `process.execPath`; a `--windows`
 * build elsewhere ships the official `node.exe` from nodejs.org.
 *
 * Run `npm run package:desktop`, which builds `dist/` first. Add `-- --windows` to build the
 * Windows bundle on macOS, with the official `node.exe` from nodejs.org.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SET_NAME } from "./import_grid3_layout.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "dist-desktop");

// The macOS architectures the bundle covers: Node's own download name on the left, the name
// `lipo` and `otool` use on the right.
const MAC_ARCHS = { arm64: "arm64", x64: "x86_64" };

// Downloaded Node binaries live here. Already ignored by git, and `npm ci` wiping it costs
// only a re-download: CI has no cache to lose either way.
const NODE_CACHE = path.join(root, "node_modules", ".cache", "adaptive-palette-node");

// The UI languages the app has, and the set it falls back to. Copies of `LANGUAGES` in
// `src/client/i18n/I18n.ts` and `DEFAULT_PALETTE_SET` in `src/client/core/PaletteStore.ts`,
// which this script can't import.
// ponytail: two copies to keep in step; add a new language to both lists.
const LANGUAGES = ["en", "sv"];
const DEFAULT_SET = "standardBlissChart";

const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", cwd: root, ...options });

/**
 * The first library in `otool -L` output that will not exist on someone else's Mac, or
 * `null` when every one of them is part of macOS.
 * @param {string} output - `otool -L` output for one binary or one slice of one.
 * @returns {string|null}
 */
function findNonSystemLib (output) {
  // The first line is the binary's own path, not a linked library.
  return output.split("\n").slice(1)
    .map((line) => line.trim().split(" ")[0])
    .find((lib) => lib && !lib.startsWith("/usr/lib/") && !lib.startsWith("/System/")) ?? null;
}

/**
 * Fail loudly if either slice of the packaged Node binary links against anything outside
 * macOS itself.
 *
 * An official nodejs.org build links only against `/usr/lib` and `/System`, so it runs on
 * any Mac. One linked against its own dylib tree at fixed paths (`@rpath/...`,
 * `/usr/local/opt/...`) runs only where that tree exists, and fails on a tester's machine
 * after the download, where nobody can fix it.
 *
 * Per slice, not once: `otool -L` on a universal binary reports only the slice native to
 * the machine running it, so a single call would leave the other architecture unchecked.
 * @param {string} binaryPath - The Node binary to check.
 * @returns {void}
 */
function checkPortable (binaryPath) {
  for (const arch of Object.values(MAC_ARCHS)) {
    const output = execFileSync("otool", ["-arch", arch, "-L", binaryPath], { encoding: "utf8" });
    const offender = findNonSystemLib(output);
    if (offender) {
      throw new Error(
        `The ${arch} slice of the Node binary being packaged links against ${offender}, ` +
        "outside macOS itself, so it will not run on a tester's Mac. Either that " +
        "architecture's nodejs.org tarball is no longer self-contained, or the cached copy " +
        "in `node_modules/.cache/adaptive-palette-node` is not one this script downloaded. " +
        "Delete that directory and package again."
      );
    }
  }
}

/**
 * The SHA-256 that a nodejs.org `SHASUMS256.txt` lists for one file, or `undefined`.
 * @param {string} sums - The contents of `SHASUMS256.txt`.
 * @param {string} name - The file's path under the release folder, such as `win-x64/node.exe`.
 * @returns {string|undefined}
 */
function publishedSha (sums, name) {
  return sums.split("\n").find((line) => line.endsWith(`  ${name}`))?.split(" ")[0];
}

/**
 * Download one file of a nodejs.org release to `file`, and fail unless it matches its
 * published SHA-256.
 * @param {string} version - The Node version, without a leading `v`.
 * @param {string} name - The file's path under the release folder.
 * @param {string} file - Where to write it. Deleted again if it fails the check.
 * @returns {string} - The file's SHA-256.
 */
function checkedDownload (version, name, file) {
  const base = `https://nodejs.org/dist/v${version}`;
  // `--retry`: each download is tens of MB, and a transient network failure should retry
  // rather than fail the build.
  run("curl", ["-fsSL", "--retry", "3", "--retry-connrefused", "-o", file, `${base}/${name}`]);
  // Catches a truncated or corrupted download. The checksums come from the same origin over
  // the same TLS connection as the file itself, so this is not a supply-chain guarantee
  // and must not be described as one.
  const sums = execFileSync(
    "curl", ["-fsSL", "--retry", "3", "--retry-connrefused", `${base}/SHASUMS256.txt`], { encoding: "utf8" }
  );
  const expected = publishedSha(sums, name);
  if (!expected) {
    throw new Error(
      `${name} is not listed in ${base}/SHASUMS256.txt, so nodejs.org's download layout has changed.`
    );
  }
  const actual = sha256(file);
  if (expected !== actual) {
    fs.rmSync(file, { force: true });
    throw new Error(
      `${name} does not match its published SHA-256. Expected ${expected}, got ${actual}.`
    );
  }
  return actual;
}

function sha256 (file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/**
 * The official nodejs.org `node.exe` for 64-bit Windows, downloaded on first use and kept in
 * `NODE_CACHE` afterwards. Used to build the Windows bundle on another system.
 * @param {string} version - The Node version, without a leading `v`.
 * @returns {string} - Path to the cached binary.
 */
function officialWindowsNode (version) {
  const cached = path.join(NODE_CACHE, version, "win-x64", "node.exe");
  // The SHA-256 the download was checked against, kept beside it. A cached `node.exe` is
  // reused only while it still matches: a corrupted or hand-placed copy is downloaded again.
  const shaFile = `${cached}.sha256`;
  if (fs.existsSync(cached) && fs.existsSync(shaFile) &&
      fs.readFileSync(shaFile, "utf8") === sha256(cached)) {
    return cached;
  }
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  // Downloaded beside `cached` and renamed, so an interrupted run never leaves a partial
  // `node.exe` that later runs would trust.
  const partial = `${cached}.partial`;
  const sha = checkedDownload(version, "win-x64/node.exe", partial);
  fs.renameSync(partial, cached);
  fs.writeFileSync(shaFile, sha);
  return cached;
}

/**
 * The official nodejs.org binary for one macOS architecture, downloaded on first use and
 * kept in `NODE_CACHE` afterwards.
 * @param {string} version - The Node version, without a leading `v`.
 * @param {string} nodeArch - `arm64` or `x64`, as nodejs.org spells it.
 * @returns {string} - Path to the cached binary.
 */
function officialNode (version, nodeArch) {
  const cached = path.join(NODE_CACHE, version, nodeArch, "node");
  if (fs.existsSync(cached)) {
    return cached;
  }
  const dir = path.dirname(cached);
  fs.mkdirSync(dir, { recursive: true });
  const tarName = `node-v${version}-darwin-${nodeArch}.tar.gz`;
  const tarball = path.join(dir, tarName);
  checkedDownload(version, tarName, tarball);
  // Extract to a staging directory and rename into place. `cached` existing is the only
  // thing a later run checks, so it must not appear until it is complete: a run interrupted
  // mid-extraction would otherwise leave a truncated binary that every later run trusts,
  // and `lipo`, `codesign` and `otool` all accept one without complaint.
  const staging = path.join(dir, "unpack");
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging);
  // `--strip-components=2` drops `node-v<version>-darwin-<arch>/bin/`, leaving `node` in `staging`.
  run("tar", ["-xzf", tarball, "-C", staging, "--strip-components=2", `node-v${version}-darwin-${nodeArch}/bin/node`]);
  fs.renameSync(path.join(staging, "node"), cached);
  fs.rmSync(staging, { recursive: true, force: true });
  fs.rmSync(tarball, { force: true });
  return cached;
}

/**
 * Build the bundle's `node`: one universal binary holding both macOS architectures.
 *
 * Not a copy of `process.execPath`. A release built on GitHub's `macos-latest` runner
 * (Apple Silicon) shipped an arm64 Node that no Intel Mac could run, and Rosetta translates
 * x64 to arm64, not the reverse. The version tracks whatever Node is running this script,
 * so the Node running it is the only thing that decides it: `node-version` in
 * `.github/workflows/package.yml` for a release, `.nvmrc` locally.
 * @param {string} nodeTarget - Where to write the merged binary.
 * @returns {void}
 */
function buildUniversalNode (nodeTarget) {
  const version = process.versions.node;
  const slices = Object.keys(MAC_ARCHS).map((nodeArch) => officialNode(version, nodeArch));
  run("lipo", ["-create", ...slices, "-output", nodeTarget]);

  const archs = execFileSync("lipo", ["-archs", nodeTarget], { encoding: "utf8" }).trim().split(/\s+/);
  const missing = Object.values(MAC_ARCHS).filter((arch) => !archs.includes(arch));
  if (missing.length > 0) {
    throw new Error(
      `The packaged Node binary covers ${archs.join(", ")} and is missing ${missing.join(", ")}. ` +
      "A bundle short an architecture does nothing at all when double-clicked on a Mac of that kind."
    );
  }
}

/**
 * Copy the launcher and a Node binary into `target`, so an entry script placed alongside
 * them can run one against the other.
 * @param {string} target - Directory to copy into.
 * @param {string} nodeName - Filename to give the Node binary.
 * @param {function(string): boolean} keep - Whether to ship a file of `launcher/`, by name.
 * @returns {void}
 */
function copyRuntime (target, nodeName, keep) {
  fs.mkdirSync(target, { recursive: true });
  const launcher = path.join(root, "launcher");
  fs.cpSync(launcher, path.join(target, "launcher"), {
    recursive: true,
    // Test files have no place in a shipped bundle.
    filter: (src) => src === launcher || (!/\.test\.[cm]?js$/.test(src) && keep(path.basename(src)))
  });
  const nodeTarget = path.join(target, nodeName);
  if (nodeName !== "node.exe") {
    buildUniversalNode(nodeTarget);
    checkPortable(nodeTarget);
  } else if (process.platform === "win32") {
    fs.copyFileSync(process.execPath, nodeTarget);
  } else {
    // A Windows bundle built elsewhere, with `--windows`.
    fs.copyFileSync(officialWindowsNode(process.versions.node), nodeTarget);
  }
  fs.chmodSync(nodeTarget, 0o755);
}

/**
 * The palette sets `INCLUDE_SETS` names, in order. Each must be a set in the build: a mistyped
 * name would otherwise ship a bundle that opens on nothing.
 * @param {string|undefined} value - `INCLUDE_SETS`: set names separated by commas.
 * @param {string} setsDir - The built `palette-sets` folder.
 * @returns {string[]} - The names, in order; empty when `value` names none.
 */
function includedSets (value, setsDir) {
  const names = (value ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  for (const name of names) {
    if (!SET_NAME.test(name)) {
      throw new Error(`INCLUDE_SETS: "${name}" is not a palette set name. Use only letters, digits, "_" and "-".`);
    }
    if (!fs.existsSync(path.join(setsDir, name, "palette_set.json"))) {
      throw new Error(
        `INCLUDE_SETS: "${name}" is not in dist/palette-sets. ` +
        "Check the name, or run `npm run build` after importing it."
      );
    }
  }
  return names;
}

/**
 * The `config.json` of a bundle made for one user: it opens on `setDir`'s set, in the language
 * of that set's start palette when the app has that language, and in `config`'s otherwise.
 * @param {object} config - The built `config.json`.
 * @param {string} setDir - The set's folder in the build.
 * @returns {object} - `config`, with `paletteSet` and `language` set.
 */
function bundleConfig (config, setDir) {
  const readJson = (file) => JSON.parse(fs.readFileSync(path.join(setDir, file), "utf8"));
  const { startPalette, palettes } = readJson("palette_set.json");
  // A palette with no `language` can have labels in every language, as the standard chart does.
  const { language } = readJson(palettes[startPalette]);
  return { ...config, paletteSet: path.basename(setDir), language: LANGUAGES.includes(language) ? language : config.language };
}

/**
 * Copy the built app in beside the binary. A palette set git does not track, such as one imported
 * from a user's grid set, holds personal data, so it is left out. `INCLUDE_SETS=mySet npm run
 * package:desktop` makes a bundle for that set's owner instead: it holds the sets named and opens
 * on the first, in its start palette's language. It also holds the standard chart, which the app
 * falls back to when `config.json` cannot be read or the page URL names that set.
 * @param {string} target - The directory `dist` goes into.
 * @param {string[]} included - The sets `INCLUDE_SETS` names, from `includedSets()`.
 * @returns {void}
 */
function copyDist (target, included) {
  const built = path.join(root, "dist");
  const setsDir = path.join(built, "palette-sets");
  const shipped = new Set(included.length > 0
    ? [DEFAULT_SET, ...included]
    : execFileSync("git", ["ls-files", "--", "public/palette-sets"], { cwd: root, encoding: "utf8" })
      .split("\n").map((file) => file.split("/")[2]).filter(Boolean));
  fs.cpSync(built, path.join(target, "dist"), { recursive: true, filter: (src) => isShipped(src, built, shipped) });
  if (included.length > 0) {
    // The bundle's copy, never `dist/config.json`, which `npm start` and the next package share.
    const configFile = path.join(target, "dist", "config.json");
    const config = bundleConfig(JSON.parse(fs.readFileSync(configFile, "utf8")), path.join(setsDir, included[0]));
    fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  }
}

/**
 * Whether `copyDist()` copies a file or folder of `dist/`: anything but a palette set not in `shipped`.
 * @param {string} src - A path in `built`.
 * @param {string} built - The `dist` folder.
 * @param {Set<string>} shipped - The names of the palette sets to ship.
 * @returns {boolean}
 */
function isShipped (src, built, shipped) {
  return path.dirname(src) !== path.join(built, "palette-sets") || shipped.has(path.basename(src));
}

/**
 * The zip's file name. A bundle made for one user is named after their first set, so it never
 * replaces the general bundle, nor is mistaken for it.
 * @param {string[]} included - The sets `INCLUDE_SETS` names.
 * @param {string} platform - "macos" or "windows".
 * @returns {string}
 */
function zipName (included, platform) {
  return `AdaptivePalette${included.length > 0 ? `-${included[0]}` : ""}-${platform}.zip`;
}

const RESPONSE_TIME_TEST = "responseTimeTest.cjs";
const isAppLauncherFile = (name) => name !== RESPONSE_TIME_TEST;

function packageMac (included) {
  const app = path.join(outDir, "Adaptive Palette.app");
  fs.rmSync(app, { recursive: true, force: true });
  const contents = path.join(app, "Contents");
  const macOS = path.join(contents, "MacOS");
  copyRuntime(macOS, "node", isAppLauncherFile);
  const launcherScript = path.join(macOS, "adaptive-palette");

  // Preflight before `exec`: catches binaries Node cannot start (wrong arch, missing dylib),
  // plus missing/corrupt `serve.cjs` or `main.cjs`, which would otherwise bypass `main.cjs`
  // error handling and make double-click appear to do nothing. `serve.cjs` is safe to require;
  // resolve `main.cjs` because requiring it runs the app.
  // `exec` remains so the shell is replaced exactly as before.
  // Pass errors to `osascript` as argv, not AppleScript source, so quotes/backslashes are safe.
  // Use `head`: Node prints the diagnosis before the stack trace, unlike `tail`.
  fs.writeFileSync(launcherScript, `#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! err=$(./node -e 'require("./launcher/serve.cjs"); require.resolve("./launcher/main.cjs")' 2>&1); then
  osascript -e 'on run argv' \\
    -e 'display dialog "Adaptive Palette could not start." & return & return & (item 1 of argv) buttons {"OK"} with icon caution' \\
    -e 'end run' -- "$(printf '%s' "$err" | head -c 500)" >/dev/null
  exit 1
fi
exec ./node launcher/main.cjs
`);
  fs.chmodSync(launcherScript, 0o755);
  copyDist(path.join(contents, "Resources"), included);
  // LSUIElement keeps a process with no window out of the Dock, where its icon could
  // only ever be a dead end -- quitting is done from inside the app.
  fs.writeFileSync(path.join(contents, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>adaptive-palette</string>
  <key>CFBundleIdentifier</key><string>org.inclusive-design.adaptive-palette</string>
  <key>CFBundleName</key><string>Adaptive Palette</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version()}</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
`);
  // Ad-hoc, not a real certificate. Testers still see the Gatekeeper warning, which
  // `docs/Deployment.md` walks them through.
  // `--deep`: the bundle carries a second executable, the copied `node` -- without it
  // only the entry script gets signed, and Apple Silicon refuses to run an unsigned
  // executable no matter how it's launched.
  run("codesign", ["--sign", "-", "--force", "--deep", app]);
  const zip = path.join(outDir, zipName(included, "macos"));
  fs.rmSync(zip, { force: true });
  // `ditto`, not `zip`: it is what keeps a bundle's structure and its signature intact.
  run("ditto", ["-c", "-k", "--keepParent", app, zip]);
  return zip;
}

function packageWindows (included) {
  const folder = path.join(outDir, "AdaptivePalette");
  fs.rmSync(folder, { recursive: true, force: true });
  copyRuntime(folder, "node.exe", isAppLauncherFile);
  fs.writeFileSync(
    path.join(folder, "AdaptivePalette.bat"),
    "@echo off\r\n\"%~dp0node.exe\" \"%~dp0launcher\\main.cjs\"\r\n"
  );
  copyDist(folder, included);
  const zip = path.join(outDir, zipName(included, "windows"));
  fs.rmSync(zip, { force: true });
  if (process.platform === "win32") {
    run("powershell", [
      "-NoProfile", "-Command",
      `Compress-Archive -Path '${folder}' -DestinationPath '${zip}'`
    ]);
  } else {
    // Apple's `zip` stores UTF-8 names without the flag that marks them as UTF-8, so Windows'
    // own extractor misreads them. Every shipped name is ASCII today; fail if one is not.
    const nonAscii = fs.readdirSync(folder, { recursive: true }).find((name) => /[^\x20-\x7e]/.test(name));
    if (nonAscii) {
      throw new Error(`${nonAscii} is not an ASCII name, which a Windows zip built here would garble. Build on Windows.`);
    }
    run("zip", ["-qr", zip, path.basename(folder)], { cwd: outDir });
  }
  return zip;
}

/**
 * The Response Time Test zip: Node, the launcher folder, and the two files the test reads,
 * `public/config.json` (the prompts) and `package.json` (the version), at the paths it reads
 * them from in the repo. See docs/ResponseTimeTest.md.
 * @returns {string} - Path to the zip.
 */
function packageResponseTimeTest () {
  const folder = path.join(outDir, "ResponseTimeTest");
  fs.rmSync(folder, { recursive: true, force: true });
  const mac = process.platform === "darwin";
  copyRuntime(folder, mac ? "node" : "node.exe", (name) => name === RESPONSE_TIME_TEST);
  fs.mkdirSync(path.join(folder, "public"));
  fs.copyFileSync(path.join(root, "public", "config.json"), path.join(folder, "public", "config.json"));
  fs.copyFileSync(path.join(root, "package.json"), path.join(folder, "package.json"));
  const zip = path.join(outDir, `ResponseTimeTest-${mac ? "macos" : "windows"}.zip`);
  fs.rmSync(zip, { force: true });
  if (mac) {
    const entry = path.join(folder, "ResponseTimeTest.command");
    // Approving this script in Privacy & Security does not approve `./node` beside it, which
    // Gatekeeper would then block too. Clearing the folder's quarantine first avoids that.
    fs.writeFileSync(entry, `#!/bin/sh
cd "$(dirname "$0")" || exit 1
xattr -dr com.apple.quarantine . 2>/dev/null
./node launcher/${RESPONSE_TIME_TEST}
`);
    fs.chmodSync(entry, 0o755);
    // Apple Silicon refuses an unsigned executable. Ad hoc, as for the app.
    run("codesign", ["--sign", "-", "--force", path.join(folder, "node")]);
    run("ditto", ["-c", "-k", "--keepParent", folder, zip]);
  } else {
    fs.writeFileSync(
      path.join(folder, "ResponseTimeTest.bat"),
      "@echo off\r\n\"%~dp0node.exe\" \"%~dp0launcher\\responseTimeTest.cjs\"\r\n"
    );
    run("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${folder}' -DestinationPath '${zip}'`]);
  }
  return zip;
}

function version () {
  return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
}

// Only when run as `node scripts/package_desktop.js`. A test imports this file for the pure
// functions it exports, and importing it must not build, sign, or zip anything.
if (import.meta.main && process.argv.includes("--response-time-test")) {
  // Needs no `dist`: the test never serves the app.
  if (process.argv.includes("--windows")) {
    throw new Error("The Response Time Test zip is built only for the system running this script; drop `--windows`.");
  }
  if (!["darwin", "win32"].includes(process.platform)) {
    throw new Error(`No Response Time Test zip is built for ${process.platform}.`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  console.log(`Packaged ${path.relative(root, packageResponseTimeTest())}`);
} else if (import.meta.main) {
  // Checked before anything is deleted, downloaded or built, so a mistyped name costs nothing.
  if (!fs.existsSync(path.join(root, "dist"))) {
    throw new Error("There is no `dist` to package. Run `npm run build` first.");
  }
  const included = includedSets(process.env.INCLUDE_SETS, path.join(root, "dist", "palette-sets"));
  fs.mkdirSync(outDir, { recursive: true });
  // `--windows` builds the Windows bundle on another system, with nodejs.org's `node.exe`.
  const zip = process.platform === "win32" || process.argv.includes("--windows")
    ? packageWindows(included)
    : process.platform === "darwin"
      ? packageMac(included)
      : (() => { throw new Error(`No desktop bundle is built for ${process.platform}.`); })();
  console.log(`Packaged ${path.relative(root, zip)}`);
}

export { bundleConfig, findNonSystemLib, includedSets, isShipped, publishedSha, zipName };
