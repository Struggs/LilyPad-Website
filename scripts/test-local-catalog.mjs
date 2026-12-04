import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { openLocalCatalog } from "../assets/js/local-catalog.mjs";
import { detailChunkKey, releaseIdentity } from "../assets/js/catalog-format.mjs";
import { indexAirportSearch } from "../assets/js/catalog-search.mjs";
import { sha256 } from "./catalog-support.mjs";

const directory = new URL("../data/catalog-build/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.local.json", directory)));
const files = new Map();
for (const entry of Object.values(manifest.artifacts)) {
    const bytes = readFileSync(new URL(entry.file, directory));
    assert.equal(sha256(bytes), entry.sha256);
    assert.equal(bytes.length, entry.rawBytes);
    files.set(entry.file, bytes);
}
assert.equal(manifest.version, sha256(releaseIdentity(manifest)));
files.set("legacy-airport-crosswalk.private.json",
    readFileSync(new URL("legacy-airport-crosswalk.private.json", directory)));

const calls = [];
function fetchFixture(path, change = { manifest }) {
    const file = path.split("/").at(-1);
    calls.push(file);
    if (file === "manifest.local.json") return Response.json(change.manifest);
    if (file === change.missing) return new Response("", { status: 404 });
    if (file === change.corrupt) return new Response("corrupt");
    return files.has(file) ? new Response(files.get(file)) : new Response("", { status: 404 });
}
const read = name => JSON.parse(files.get(manifest.artifacts[name].file));
const catalog = await openLocalCatalog(path => fetchFixture(path));
assert.deepEqual(calls, ["manifest.local.json", manifest.artifacts.map.file]);
const firstPoint = catalog.mapPoints().next().value;
assert.equal(catalog.count, 72724);
assert.equal(catalog.byIdentity({ ...firstPoint, namespace: "hosted" }), null);
assert.equal(await catalog.select({ ...firstPoint, release: "older" }), null);

const rows = read("search");
const facility = rows.find(row => !row[6]);
const [result] = await catalog.search(facility[9]);
assert.equal(result.id, facility[0]);
assert.equal((await catalog.select(result)).code, "");
const chunk = manifest.artifacts[`details-${detailChunkKey(result.id)}`].file;
await catalog.select(result);
assert.equal(calls.filter(file => file === chunk).length, 1);
const historic = Object.keys(manifest.artifacts).filter(key => key.startsWith("details-"))
    .flatMap(read).find(row => row.status === "closed");
const [closed] = await catalog.search(`history:${historic.sourceAirportId}`);
assert.equal(closed.operationalStatus, "closed");
assert.ok(!(await catalog.search(historic.sourceAirportId)).some(row => row.id === historic.id));
const legacy = await catalog.hydrate("legacy:BNA");
assert.equal(legacy.code, "BNA");
assert.equal(await catalog.hydrate("legacy:WFR"), null);

const oldRoutes = JSON.parse(readFileSync(new URL("../public/data/routes.json", import.meta.url)));
let verifiedRoutes = 0;
for (const [code, expected] of Object.entries(oldRoutes)) {
    const origin = (await catalog.search(code)).find(row => row.code === code);
    const destinations = await catalog.destinations(origin);
    assert.deepEqual(destinations.map(row => row.code), expected);
    verifiedRoutes += destinations.length;
}
assert.equal(verifiedRoutes, 66);

await assert.rejects(openLocalCatalog(path => fetchFixture(path, {
    manifest: { ...manifest, namespace: "hosted" }
})), /namespace/);
await assert.rejects(openLocalCatalog(path => fetchFixture(path, {
    manifest: { ...manifest, version: "f".repeat(64) }
})), /version/);
const degraded = await openLocalCatalog(path => fetchFixture(path, {
    manifest, missing: manifest.artifacts.search.file, corrupt: manifest.artifacts.routes.file
}));
await assert.rejects(degraded.search("LHR"), /request failed/);
await assert.rejects(degraded.destinations(degraded.mapPoints().next().value), /integrity/);
assert.equal(degraded.count, 72724);
const missingDetail = await openLocalCatalog(path => fetchFixture(path, { manifest, missing: chunk }));
await assert.rejects(missingDetail.select(result), /request failed/);
assert.equal(missingDetail.count, 72724);

// Verify an explicitly retired record, absent from the real fixture, without changing any file.
const synthetic = structuredClone(manifest);
const bucket = `details-${detailChunkKey(historic.id)}`;
const retiredRows = read(bucket).map(row => row.id === historic.id ? { ...row, status: "unknown", active: false } : row);
const bytes = Buffer.from(JSON.stringify(retiredRows));
const hash = sha256(bytes);
synthetic.artifacts[bucket] = { ...synthetic.artifacts[bucket], file: `${bucket}.${hash}.json`, sha256: hash, rawBytes: bytes.length };
files.set(synthetic.artifacts[bucket].file, bytes);
synthetic.version = sha256(releaseIdentity(synthetic));
const retiredCatalog = await openLocalCatalog(path => fetchFixture(path, { manifest: synthetic }));
assert.equal((await retiredCatalog.search(`history:${historic.sourceAirportId}`))[0].active, false);

const memoryBefore = process.memoryUsage().heapUsed;
const start = performance.now();
const find = indexAirportSearch(rows);
const indexMs = performance.now() - start;
const times = Array.from({ length: 40 }, (_, i) => {
    const now = performance.now();
    find(["LHR", "London", "international", "unmatched airport", "Canada"][i % 5]);
    return performance.now() - now;
}).sort((a, b) => a - b);
console.log(JSON.stringify({
    verifiedRoutes, searchRecords: rows.length, indexMs: +indexMs.toFixed(1),
    searchP95Ms: +times[37].toFixed(1), heapDeltaMiB: +((process.memoryUsage().heapUsed - memoryBefore) / 1048576).toFixed(1)
}));
console.log("PASS: artifacts, lazy loading, route order, cache, portable and historical identity, missing and corrupt responses");
