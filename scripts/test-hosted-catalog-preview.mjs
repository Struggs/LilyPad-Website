import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { HOSTED_CATALOG_BASE, HOSTED_CATALOG_POINTER, HOSTED_NAMESPACE, LOCAL_NAMESPACE } from "../assets/js/catalog-format.mjs";
import { openHostedCatalog } from "../assets/js/local-catalog.mjs";
import { airportVisibilityModes, buildAirportGrid, filterAirportGrid, markerLimits, startAirportLod, visibleAirportMarkers } from "../assets/js/airport-lod.mjs";

const root = new URL("../dist/hosted-preview/", import.meta.url);
const read = pathname => readFileSync(new URL(pathname.slice(1), root));
const manifest = JSON.parse(read(HOSTED_CATALOG_POINTER));
const requests = [];
const legacy = new Map();
function serve(pathname) {
    requests.push(pathname);
    return new Response(read(pathname));
}
const started = performance.now();
const catalog = await openHostedCatalog(serve, async () => legacy);
const startupMs = performance.now() - started;
assert.equal(catalog.namespace, HOSTED_NAMESPACE);
assert.equal(catalog.count, 72724);
assert.deepEqual(requests, [HOSTED_CATALOG_POINTER, HOSTED_CATALOG_BASE + manifest.artifacts.map.file]);
const grid = buildAirportGrid(catalog.mapPoints());
const byMode = Object.fromEntries(airportVisibilityModes.map(mode => [
    mode, filterAirportGrid(grid, mode).flatMap(cell => cell.points.map(({ airport }) => airport))
]));
assert.equal(byMode.commercial.length, 4329);
assert.equal(byMode.all.length, 72724);
assert.ok(byMode.popular.length > 1000 && byMode.popular.length < byMode.commercial.length);
assert.ok(byMode.popular.every(airport => airport.scheduledService));
assert.ok(byMode.popular.some(airport => airport.type === "small_airport"));
assert.ok(new Set(byMode.popular.map(airport => Math.floor(airport.lng / 30))).size >= 10);

const view = { lat: 40, lng: -74, width: 900, height: 650, altitude: 1.8 };
const project = point => ({ x: (point.lng + 180) * 2.5, y: (90 - point.lat) * 3.5 });
const times = [];
for (const mode of airportVisibilityModes) {
    const eligible = new Set(byMode[mode].map(point => point.id));
    const selectionGrid = filterAirportGrid(grid, mode);
    for (const level of [0, 1, 2]) {
        for (let run = 0; run < 10; run++) {
            const start = performance.now();
            const markers = visibleAirportMarkers(selectionGrid, view, level, project);
            times.push(performance.now() - start);
            assert.ok(markers.length <= markerLimits[level]);
            for (const marker of markers) {
                if (marker.members) assert.equal(marker.clusterCount, marker.members.length);
                for (const member of marker.members ?? [marker]) assert.ok(eligible.has(member.id));
            }
        }
    }
}
const beforeModes = requests.length;
const lod = startAirportLod({ read: () => view, projector: () => project, subscribe: () => () => {} },
    catalog.mapPoints(), () => {}, "popular");
assert.equal(lod.visibleAirports().length, byMode.popular.length);
for (const mode of ["commercial", "all", "popular"]) assert.equal(lod.setMode(mode).length, byMode[mode].length);
assert.equal(requests.length, beforeModes);
lod.dispose();

const cold = performance.now();
const [heathrow] = await catalog.search("LHR");
const initialSearchMs = performance.now() - cold;
assert.equal(heathrow.code, "LHR");
assert.equal(requests.length, 3, "search loads only the search artifact");
const warm = [];
for (const query of Array.from({ length: 12 }, () => ["HND", "Bengaluru", "LHR", "Kobuleti", "Santiago"]).flat()) {
    const start = performance.now();
    assert.ok((await catalog.search(query)).length > 0);
    warm.push(performance.now() - start);
}
const searchRows = JSON.parse(read(HOSTED_CATALOG_BASE + manifest.artifacts.search.file));
const workerFile = readdirSync(new URL("assets/", root)).find(name => /^catalog-search\.worker-.*\.js$/.test(name));
assert.ok(workerFile, "the Preview build must ship a same-origin search worker");
const messages = [];
const self = { postMessage: message => messages.push(message) };
runInNewContext(read("/assets/" + workerFile).toString(), { self });
self.onmessage({ data: { rows: searchRows } });
self.onmessage({ data: { id: 1, query: "LHR" } });
assert.equal(messages[0].ids[0], heathrow.id);
const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url)));
assert.ok(vercel.headers.some(rule => rule.headers.some(header =>
    header.key === "Content-Security-Policy" && header.value.includes("worker-src 'self'"))));
const withoutIata = searchRows.find(row => row[6] === null && !row[7] && row[8]);
assert.ok((await catalog.search(withoutIata[8])).some(point => point.id === withoutIata[0]));
const details = JSON.parse(read(HOSTED_CATALOG_BASE + manifest.artifacts["details-0"].file));
const closed = details.find(row => row.status === "closed");
assert.equal((await catalog.search("history:" + closed.sourceAirportId))[0].operationalStatus, "closed");
const selectedDetails = await catalog.hydrate(heathrow.reference);
legacy.set("LHR", { ...selectedDetails, reference: heathrow.reference });
legacy.set("WSI", null);
assert.equal((await catalog.hydrate("legacy:LHR")).id, heathrow.id);
assert.equal(await catalog.hydrate("legacy:WSI"), null);
assert.equal((await catalog.destinations(heathrow)).length, 6);
assert.ok(requests.every(url => url === HOSTED_CATALOG_POINTER || url.startsWith(HOSTED_CATALOG_BASE)));

await assert.rejects(openHostedCatalog(url => {
    assert.equal(url, HOSTED_CATALOG_POINTER);
    return new Response(JSON.stringify({ ...manifest, namespace: LOCAL_NAMESPACE }));
}), /namespace/);
await assert.rejects(openHostedCatalog(url => url === HOSTED_CATALOG_POINTER
    ? serve(url) : new Response("corrupt")), /integrity/);
await assert.rejects(openHostedCatalog(() => new Response(null, { status: 404 })), /404/);
catalog.dispose();
const percentile = (list, pct) => [...list].sort((a, b) => a - b)[Math.ceil(list.length * pct) - 1];
console.log(JSON.stringify({
    eligible: Object.fromEntries(airportVisibilityModes.map(mode => [mode, byMode[mode].length])),
    startupMs, initialSearchMs, warmSearchP50Ms: percentile(warm, 0.50),
    warmSearchP95Ms: percentile(warm, 0.95), selectionP95Ms: percentile(times, 0.95)
}));
