import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fetchCatalog } from "../src/fetch.js";
import { initialState, listView } from "../src/render.js";

test("topic discovery skips explicit license bypasses but retains legitimate plugins", async (t) => {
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
  assert.deepEqual(catalog.plugins.map(({ id }) => id).sort(), ["curated", "fixture/clean-effect"]);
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
