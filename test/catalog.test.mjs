import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fetchCatalog } from "../src/fetch.js";
import { initialState, listView } from "../src/render.js";

test("topic discovery skips explicit license bypasses but retains legitimate plugins", async (t) => {
  const repo = (name, description) => ({
    name, full_name: `fixture/${name}`, description,
    topics: ["vst3"], license:{spdx_id:"MIT"}, html_url: `https://github.com/fixture/${name}`,
  });
  const items = [
    repo("fake-bundle", "VST3 plugin bundle with a keygen activator"),
    repo("license-crack", "VST3 plugin bundle"),
    repo("fake-effect", "Cracked VST3 plugin with activation bypass"),
    repo("clean-effect", "VST3 plugin to unlock parameters and add vinyl crackle"),
    repo("curated", "VST3 plugin also indexed by the registry"),
    repo("gone", "VST3 plugin that disappeared"),
    {...repo("unknown-license", "VST3 plugin with no license"), license:null},
    repo("installer-only", "VST3 plugin with only a binary"),
    {...repo("seo-spam", "VST3 plugin"), topics:["vst3","beginner-commercial-plugin-product", "free-commercial-plugin-product","commercial-plugin-product-installer"]},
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
        dead: {
          versions: { "1": {
            name: "Dead registry plugin", author: "Fixture", url: "https://github.com/fixture/gone",
            files: [{ contains: ["vst3"], url: "https://example.com/fixture.zip" }],
          } },
        },
      } });
    }
    if (hostname === "api.github.com") {
      const {pathname} = new URL(input);
      if (pathname === "/search/repositories") return Response.json({ items });
      const name = pathname.split("/")[3];
      if (name === "gone") return new Response("Not Found", {status:404});
      if (pathname.includes("/git/trees/")) return Response.json({tree:[
        {path: name === "installer-only" ? "src/setup.exe" : "Source/PluginProcessor.cpp", type:"blob", mode:"100644"},
      ]});
      return Response.json({full_name:"fixture/"+name, private:false, disabled:false, size:1,
        default_branch:"main", license:{spdx_id:name === "unknown-license" ? "NOASSERTION" : "MIT"}});
    }
    if (hostname === "blog.landr.com") return new Response('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"__APOLLO_STATE__":{}}}}</script>');
    if (hostname === "bedroomproducersblog.com" || hostname === "splice.com") return Response.json([]);
    throw new Error(`Unexpected fixture request: ${input}`);
  });
  const { catalog } = await fetchCatalog();
  assert.deepEqual(catalog.plugins.map(({ id }) => id).sort(), ["curated", "fixture/clean-effect", "fixture/unknown-license"]);
  assert.equal(catalog.plugins.find(({id}) => id === "fixture/unknown-license").license, null);
  assert.equal(catalog.plugins.find(({id}) => id === "fixture/unknown-license").verified, false);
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
