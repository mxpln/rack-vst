/** Public GitHub discovery guardrails. Metadata and tree paths only: no code or installers run. */
/** Missing or ambiguous licensing is displayed, never used as a rejection rule. */
export function displayLicense(license) {
  return typeof license === "string" && !/^(?:NOASSERTION|OTHER)$/i.test(license) && license.trim()
    ? license.toLowerCase() : null;
}

const ignored = /^(?:\.git[^/]*|node_modules|vendor|third[-_]?party|externals?|dependencies|deps|submodules|docs?|examples?|tests?|testdata|fixtures?|assets?|build|dist|releases?|installers?)(?:\/|$)/i;
const implementation = /\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx|m|mm|rs|cs|swift|zig|nim|d|pas|f|f90|faust|dsp|go|java|kt|js|jsx|ts|tsx|lua)$/i;
const sourceDir = /(?:^|\/)(?:src|source|sources|code|lib|libs|crates|modules)(?:\/|$)/i;
const pluginDir = /(?:^|\/)(?:dsp|audio|plugin|plugins|processors?|instruments?|effects?|synths?)(?:\/|$)/i;
const boilerplate = /(?:^|\/)(?:config(?:uration)?|settings|store|paths?|errors?|installer|install|setup|bootstrap|registry|cli|download(?:er)?|updater|constants?|utils?|helpers?)[-_\w]*\.[a-z0-9]+$/i;
const buildFile = /(?:^|\/)(?:CMakeLists\.txt|Cargo\.toml|Makefile|meson\.build|build\.zig|[^/]+\.(?:jucer|vcxproj|csproj|sln|xcodeproj|nimble)|project\.pbxproj|Package\.swift|build\.gradle(?:\.kts)?|pom\.xml)$/i;
const pluginFile = /(?:^|\/)[^/]*(?:plugin|processor|dsp|vst|clap|audio|synth|effect)[^/]*\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx|m|mm|rs|cs|swift|zig|nim|d|pas|faust|dsp|go|java|kt|js|jsx|ts|tsx|lua)$/i;

/** A real source blob, not just a directory, README, lockfile, release or binary.
 * Accept nested workspaces and flat projects; no framework or language whitelist
 * at the repository level, no star threshold, and no literal src requirement.
 */
export function hasSourceEvidence(entries) {
  const paths = entries.filter(e => e?.type === "blob" && typeof e.path === "string" &&
    e.mode !== "120000" && e.size !== 0 && !e.path.split("/").some(part => ignored.test(part))).map(e => e.path);
  const files = paths.filter(path => implementation.test(path) && !boilerplate.test(path));
  // A directory or config/installer stub can be fabricated. Look for actual
  // plugin-facing implementation names/paths, a build plus implementation,
  // or a non-boilerplate native implementation inside a source directory. A Rust lib.rs is a real
  // library entry point even if the build manifest is in a parent workspace.
  return files.some(path => pluginDir.test(path) || pluginFile.test(path) ||
    /(?:^|\/)lib\.rs$/i.test(path)) ||
    (files.length > 0 && paths.some(path => buildFile.test(path))) ||
    files.some(path => sourceDir.test(path) &&
      /\.(?:c|cc|cpp|cxx|rs|cs|swift|m|mm|zig|nim|d|pas|faust|dsp|go|java|kt)$/i.test(path));
}

export function validRepoKey(key) {
  return typeof key === "string" && /^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i.test(key) &&
    !key.endsWith("/.") && !key.endsWith("/..");
}

export function githubRepoUrl(key) {
  if (!validRepoKey(key)) throw new Error("Invalid GitHub repository identifier");
  return "https://api.github.com/repos/" + key.split("/").map(encodeURIComponent).join("/");
}

/** One authenticated metadata query per 25 distinct repository keys, rather
 * than spending the workflow's ~1,000 REST calls/hour on registry duplicates.
 * A rate limit, partial/invalid response or non-NOT_FOUND error aborts refresh.
 */
export async function inspectRepositories(keys, { request, token = "", log = () => {} }) {
  const unique = [...new Set(keys)].filter(validRepoKey);
  const result = new Map();
  if (token) {
    for (let offset = 0; offset < unique.length; offset += 25) {
      const batch = unique.slice(offset, offset + 25);
      const fields = batch.map((key, index) => {
        const [owner, name] = key.split("/");
        return `r${index}: repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(name)}) {
          nameWithOwner isPrivate isDisabled isEmpty
          defaultBranchRef { target { oid } }
        }`;
      }).join("\n");
      const { json } = await request("https://api.github.com/graphql", {
        Authorization: `Bearer ${token}`, "Content-Type": "application/json",
      }, { method: "POST", body: JSON.stringify({ query: `query { ${fields} }` }) });
      const missing = new Set();
      for (const error of json.errors || []) {
        const alias = error.path?.[0];
        if (error.type !== "NOT_FOUND" || error.path?.length !== 1 ||
            !batch.some((_, i) => alias === `r${i}`) || json.data?.[alias] !== null) {
          throw new Error("GitHub repository validation returned an incomplete response");
        }
        missing.add(alias);
      }
      for (const [index, key] of batch.entries()) {
        const alias = `r${index}`;
        if (missing.has(alias)) { result.set(key, null); continue; }
        const fact = json.data?.[alias];
        if (!fact || !validRepoKey(fact.nameWithOwner) ||
            typeof fact.isPrivate !== "boolean" || typeof fact.isDisabled !== "boolean" ||
            typeof fact.isEmpty !== "boolean") {
          throw new Error("GitHub repository validation returned incomplete metadata");
        }
        result.set(key, fact.isPrivate || fact.isDisabled ? null : {
          key: fact.nameWithOwner,
          ref: fact.defaultBranchRef?.target?.oid || null,
          empty: fact.isEmpty,
        });
      }
      log(`validated repository metadata: ${Math.min(offset + batch.length, unique.length)}/${unique.length}`);
    }
  } else {
    // Unauthenticated runs have a much smaller REST budget. Fail visibly on
    // exhaustion rather than overwriting the working catalog with partial data.
    for (const key of unique) {
      try {
        const { json } = await request(githubRepoUrl(key));
        if (!validRepoKey(json?.full_name) || typeof json.private !== "boolean" || typeof json.disabled !== "boolean") {
          throw new Error("GitHub repository validation returned incomplete metadata");
        }
        result.set(key, json.private || json.disabled ? null : {
          key: json.full_name,
          ref: json.default_branch || null, empty: json.size === 0,
        });
      } catch (error) {
        if (error.status !== 404 && error.status !== 410) throw error;
        result.set(key, null);
      }
    }
  }
  return result;
}

export async function inspectSource(fact, { request, token = "" }) {
  if (!fact || fact.empty || !fact.ref) return false;
  const url = `${githubRepoUrl(fact.key)}/git/trees/${encodeURIComponent(fact.ref)}?recursive=1`;
  try {
    const { json } = await request(url, token ? { Authorization: `Bearer ${token}` } : {});
    if (!Array.isArray(json?.tree)) throw new Error("GitHub source validation returned invalid tree data");
    // A positive source match is sufficient even for a truncated large tree.
    // No evidence in a truncated tree means hold for review, not a malware verdict.
    return hasSourceEvidence(json.tree);
  } catch (error) {
    if ([404, 409, 410].includes(error.status)) return false;
    throw error;
  }
}

/** High-signal keyword stuffing, not ordinary platform or format tags.
 * Hold when several long product-search phrases mix OS/free/beginner and
 * installer/download wording. A single "free-vst" or "android" never qualifies.
 */
export function hasStuffedInstallTopics(topics = []) {
  const long = [...new Set(topics.map(topic => String(topic).toLowerCase()))]
    .filter(topic => topic.split(/[-_]+/).length >= 4);
  const marketing = long.filter(topic => /^(?:free|beginner|macos|windows|android|linux)[-_]/.test(topic));
  const install = long.filter(topic => /[-_](?:install|installer|installation|download)$/.test(topic));
  return marketing.length >= 1 && install.length >= 1 && new Set([...marketing, ...install]).size >= 3;
}
