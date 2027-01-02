import assert from "node:assert/strict";
import test from "node:test";
import { displayLicense, hasSourceEvidence } from "../src/github-trust.js";

const blob = (path, mode = "100644") => ({ path, type: "blob", mode });
test("source evidence accepts different project layouts, including root-only and workspaces", () => {
  for (const files of [
    [blob("src/lib.rs")],
    [blob("source/main.cpp")],
    [blob("Source/PluginProcessor.cpp")],
    [blob("plugin.cpp")],
    [blob("CMakeLists.txt"), blob("engine.cc")],
    [blob("plugins/new-gem/engine.rs")],
    [blob("engine/Makefile"), blob("engine/voice.c")],
    [blob("processor.dsp")],
  ]) assert.equal(hasSourceEvidence(files), true, JSON.stringify(files));
});
test("no source claim for empty folders, docs, binaries, dependencies or symlinks", () => {
  for (const files of [
    [{path:"src",type:"tree"}],
    [blob("README.md"), blob("LICENSE"), blob("plugin.vst3"), blob("src/installer.exe")],
    [blob("docs/PluginProcessor.cpp"), blob("vendor/src/lib.rs")],
    [blob("src/lib.rs","120000")],
    [blob("CMakeLists.txt"), blob("README.md")],
  ]) assert.equal(hasSourceEvidence(files), false, JSON.stringify(files));
});
test("missing and ambiguous licenses are labeled as unspecified", () => {
  for (const key of ["MIT", "gpl-3.0", "LGPL-2.1-or-later", "Apache-2.0"]) assert.equal(displayLicense(key),key.toLowerCase());
  for (const key of [null, "", "NOASSERTION", "OTHER"]) assert.equal(displayLicense(key),null);
});

import { hasStuffedInstallTopics, inspectRepositories, inspectSource } from "../src/github-trust.js";
test("commercial installer keyword stuffing is held, ordinary free/platform tags survive", () => {
  assert.equal(hasStuffedInstallTopics([
    "android", "audio", "beginner-xln-audio-ds-drum", "free-xln-audio-addictive-drums",
    "macos-xln-audio-addictive-drums", "vst", "xln-audio-life-install",
  ]), true);
  assert.equal(hasStuffedInstallTopics(["android", "audio", "vst", "free-vst", "plugin", "macos"]), false);
});
test("batched validation distinguishes actual missing/private repositories from API errors", async () => {
  const fact = { nameWithOwner: "Fixture/Gem", isPrivate: false, isDisabled: false,
    isEmpty: false, licenseInfo: { spdxId: "MIT" }, defaultBranchRef: { target: { oid: "abc" } } };
  const opts = { token: "fixture-token", request: async (url, headers, options) => {
    assert.equal(url, "https://api.github.com/graphql");
    assert.equal(headers.Authorization, "Bearer fixture-token");
    assert.match(JSON.parse(options.body).query, /repository\(owner:"fixture",name:"gem"\)/);
    return { json: { data: { r0: fact, r1: null, r2: {...fact, isPrivate:true} },
      errors: [{ type: "NOT_FOUND", path: ["r1"] }] } };
  } };
  const map = await inspectRepositories(["fixture/gem", "fixture/gone", "fixture/private", "fixture/gem"], opts);
  assert.equal(map.size,3);
  assert.equal(map.get("fixture/gem").key,"Fixture/Gem");
  assert.equal(map.get("fixture/gone"),null);
  assert.equal(map.get("fixture/private"),null);
  for (const json of [
    {errors:[{type:"RATE_LIMITED"}]},
    {data:{r0:null}},
    {data:{r0:fact},errors:[{type:"FORBIDDEN",path:["r0"]}]},
  ]) await assert.rejects(inspectRepositories(["fixture/gem"], {...opts, request:async()=>({json})}), /validation/);
});
test("tree validation keeps genuine source and never treats 403 or 429 as a dead repo", async () => {
  const fact = { key: "fixture/gem", ref: "abc", empty: false };
  assert.equal(await inspectSource(fact,{request:async()=>({json:{tree:[blob("Source/PluginProcessor.cpp")]}})}), true);
  assert.equal(await inspectSource(fact,{request:async()=>({json:{tree:[blob("README.md"),blob("src/setup.exe")]}})}), false);
  for (const status of [403,429,500]) await assert.rejects(inspectSource(fact,{request:async()=>{throw Object.assign(new Error("API failed"),{status})}}),/API failed/);
});
test("fake source folders containing only installer and config stubs do not count", () => {
  for (const files of [
    ["src/config.cpp", "src/config.py", "lib/paths.py"],
    ["app/store.ts"],
    ["files/config.rs", "files/errors.rs", "files/installer.rs", "files/paths.rs", "files/registry.rs"],
    ["Cargo.toml", "src/installer.rs", "src/config.rs"],
  ]) assert.equal(hasSourceEvidence(files.map(path => blob(path))), false, files.join(", "));
  assert.equal(hasSourceEvidence([blob("src/config.cpp"), blob("src/Voice.cpp"), blob("CMakeLists.txt")]), true);
});
