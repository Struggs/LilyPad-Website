import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airportLevel, buildAirportGrid, clusterFocusAltitude, markerLimits, startAirportLod, visibleAirportMarkers } from "../assets/js/airport-lod.mjs";
import { indexOverlappingAirports } from "../assets/js/airport-cluster-picker.mjs";

assert.deepEqual([1.8, 1.1, 0.5].map(value => airportLevel(value)), [0, 1, 2]);
assert.equal(airportLevel(1.3, 0), 0);
assert.equal(airportLevel(1.25, 0), 1);
assert.equal(airportLevel(1.5, 1), 1);
assert.equal(airportLevel(1.55, 1), 0);
assert.equal(airportLevel(0.68, 1), 1);
assert.equal(airportLevel(0.62, 1), 2);
assert.equal(airportLevel(0.74, 2), 2);
assert.equal(airportLevel(0.78, 2), 1);
assert.equal(airportLevel(0.45, 0), 2);
assert.equal(airportLevel(1.8, 2), 0);
assert.equal(clusterFocusAltitude(0, 1.8), 1.05);
assert.equal(clusterFocusAltitude(1, 1.05), 0.58);
assert.equal(clusterFocusAltitude(2, 0.58), 0.45);
assert.equal(clusterFocusAltitude(2, 0.45), null);

const urls = new URL("../data/catalog-build/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.local.json", urls)));
const rows = JSON.parse(readFileSync(new URL(manifest.artifacts.map.file, urls)));
const airports = rows.map(([id, lat, lng, type, score]) => ({ id, lat: lat / 100000, lng: lng / 100000, type, score }));
const gridStart = performance.now();
const grid = buildAirportGrid(airports);
const indexMs = performance.now() - gridStart;
const radians = Math.PI / 180;
// Perspective projection for a camera looking at the center of a unit sphere.
function projector(view) {
    const phi = view.lat * radians, lambda = view.lng * radians;
    const sin = Math.sin(phi), cos = Math.cos(phi);
    const focal = view.height / (2 * Math.tan(25 * radians));
    return point => {
        const lat = point.lat * radians, delta = point.lng * radians - lambda;
        const along = Math.cos(lat) * Math.cos(delta), up = Math.sin(lat);
        const depth = (1 + view.altitude) - (cos * along + sin * up);
        return {
            x: view.width / 2 + focal * Math.cos(lat) * Math.sin(delta) / depth,
            y: view.height / 2 - focal * (cos * up - sin * along) / depth
        };
    };
}
const fixtures = [
    { lat: 36, lng: -86, altitude: 1.8, width: 1280, height: 720 },
    { lat: 40, lng: -74, altitude: 1.05, width: 1280, height: 720 },
    { lat: 35, lng: 139, altitude: 0.45, width: 1280, height: 720 },
    { lat: 89, lng: 179, altitude: 0.5, width: 390, height: 550 },
    { lat: 0, lng: -179, altitude: 1.8, width: 390, height: 550 }
];
const times = [];
for (let run = 0; run < 12; run++) {
    for (const view of fixtures) {
        const level = airportLevel(view.altitude);
        const start = performance.now();
        const markers = visibleAirportMarkers(grid, view, level, projector(view));
        times.push(performance.now() - start);
        assert.ok(markers.length <= markerLimits[level]);
        assert.equal(new Set(markers.map(point => point.id)).size, markers.length);
    }
}
const seam = buildAirportGrid([
    { id: "a", lat: 5, lng: 179.8, score: 1 },
    { id: "b", lat: 5, lng: -179.8, score: 2 },
    { id: "hidden", lat: 5, lng: 0, score: 99 }
]);
const clustered = visibleAirportMarkers(seam, { lat: 5, lng: 180, altitude: 1.8, width: 100, height: 100 }, 0, () => ({ x: 50, y: 50 }));
assert.deepEqual(clustered.map(point => [point.id, point.clusterCount]), [["cluster:0:b", 2]]);
assert.deepEqual(clustered[0].members.map(point => point.id).sort(), ["a", "b"]);
const overlaps = indexOverlappingAirports([
    { id: "a", lat: 5, lng: 180 }, { id: "b", lat: 5, lng: -180 },
    { id: "c", lat: 90, lng: 30 }, { id: "d", lat: 90, lng: -100 }
]);
assert.deepEqual(overlaps({ lat: 5.000001, lng: 180 }).map(point => point.id), ["a", "b"]);
assert.deepEqual(overlaps({ lat: 90, lng: 0 }).map(point => point.id), ["c", "d"]);

let view = fixtures[0], listener;
const renders = [];
const stop = startAirportLod({
    read: () => view, projector,
    subscribe(fn) { listener = fn; return () => { listener = null; }; }
}, airports, markers => renders.push(markers));
assert.equal(renders.length, 1);
for (const sample of fixtures.slice(1)) { view = sample; listener(view); }
await new Promise(resolve => setTimeout(resolve, 240));
assert.equal(renders.length, 2, "Only the final rapid camera state should render");
stop.dispose();
assert.equal(listener, null);
const beforeRestart = renders.length;
const stopAgain = startAirportLod({
    read: () => view, projector,
    subscribe(fn) { listener = fn; return () => { listener = null; }; }
}, airports, markers => renders.push(markers));
listener(view);
stopAgain.dispose();
await new Promise(resolve => setTimeout(resolve, 220));
assert.equal(renders.length, beforeRestart + 1, "A disposed subscription must not render its scheduled update");
assert.equal(listener, null);
times.sort((a, b) => a - b);
console.log(`PASS LOD budgets, hysteresis, polar/date-line visibility, stable clusters and debouncing. Grid ${indexMs.toFixed(1)} ms; selection/cluster p95 ${times[Math.ceil(times.length * 0.95) - 1].toFixed(1)} ms (Node perspective fixture).`);
