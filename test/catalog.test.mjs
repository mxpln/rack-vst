import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fetchCatalog } from "../src/fetch.js";
import { initialState, listView } from "../src/render.js";

const nonAudioRepos = [
  "cemonline96/boris-fx-silhouette",
  "clistone1987/x64dbg",
  "debralabs/color-finale-2",
  "kofi-studio2003/thinking-particles",
  "priyajiang/chaos-scatter",
  "qingbhatia/redgiant-knoll-light-factory",
  "raymondhenderson04/videocopilot-element-3d",
  "rlong2002/chaos-vray-6-for-revit",
  "sdksmallquery1/chaos-vray-6-for-rhino",
  "sea-warm02/videocopilot-optical-flares",
  "shyamplus7185/videocopilot-heat-distortion",
  "trivediahmet9309/videocopilot-saber",
  "umeshc46/videocopilot-sure-target-2",
];

test("topic discovery skips flagged repos and explicit license bypasses but retains legitimate plugins", async (t) => {
  const repo = (name, description) => ({
    name, full_name: `fixture/${name}`, description,
    topics: ["vst3"], html_url: `https://github.com/fixture/${name}`,
  });
  const items = [
    repo("fake-bundle", "VST3 plugin bundle with a keygen activator"),
    repo("license-crack", "VST3 plugin bundle"),
    repo("fake-effect", "Cracked VST3 plugin with activation bypass"),
    repo("clean-effect", "VST3 plugin to unlock parameters and add vinyl crackle"),
    repo("curated", "VST3 plugin also indexed by the registry"),
    repo("visual-synth", "VST3 plugin with an After Effects-inspired visualizer"),
    ...nonAudioRepos.map((full_name) => ({
      ...repo(full_name.split("/")[1], "Windows plugin with configurable effects"),
      full_name: full_name.toUpperCase(),
      topics: ["vst3", "aax"],
    })),
  ];
  t.mock.method(globalThis, "fetch", async (input) => {
    const { hostname } = new URL(input);
    if (hostname === "open-audio-stack.github.io") {
      return Response.json({ plugins: {
        curated: {
          versions: { "1": {
            name: "Curated synth",
            author: "Fixture",
            url: "https://github.com/fixture/curated",
            files: [{ contains: ["vst3"], url: "https://example.com/fixture.zip" }],
          } },
        },
      } });
    }
    if (hostname === "api.github.com") return Response.json({ items });
    if (hostname === "blog.landr.com") return new Response('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"__APOLLO_STATE__":{}}}}</script>');
    if (hostname === "bedroomproducersblog.com" || hostname === "splice.com") return Response.json([]);
    throw new Error(`Unexpected fixture request: ${input}`);
  });
  const { catalog } = await fetchCatalog();
  assert.deepEqual(catalog.plugins.map(({ id }) => id).sort(), ["curated", "fixture/clean-effect", "fixture/visual-synth"]);
});

test("committed catalog no longer surfaces the flagged listing and its counts agree", () => {
  const catalog = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
  const state = { ...initialState(), query: "respocket-FabFilter-2026" };
  assert.ok(!catalog.plugins.some(({ id }) => id === "miraalwavefearless/respocket-fabfilter-2026"));
  assert.equal(catalog.counts.total, catalog.plugins.length);
  assert.equal(catalog.counts.githubOnly, catalog.plugins.filter(({ source }) => source === "github").length);
  assert.equal(catalog.counts.vst3, catalog.plugins.filter(({ formats }) => formats.includes("vst3")).length);
  assert.doesNotMatch(listView(catalog, state).list, /respocket-FabFilter-2026/i);
});

test("committed catalog does not contain the confirmed non-audio GitHub records", () => {
  const catalog = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
  for (const id of nonAudioRepos) {
    assert.ok(!catalog.plugins.some((plugin) => plugin.source === "github" && plugin.repo === id), id);
  }
  assert.equal(catalog.counts.total, catalog.plugins.length);
  assert.equal(catalog.counts.githubOnly, catalog.plugins.filter(({ source }) => source === "github").length);
  for (const format of ["vst3", "clap", "lv2"]) {
    assert.equal(catalog.counts[format], catalog.plugins.filter(({ formats }) => formats.includes(format)).length);
  }
});
