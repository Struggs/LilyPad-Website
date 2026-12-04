const radians = Math.PI / 180;
const cellSize = 5;
export const markerLimits = [60, 150, 300];
export const airportVisibilityModes = ["popular", "commercial", "all"];

function unit(lat, lng) {
    const cos = Math.cos(lat * radians);
    return [cos * Math.cos(lng * radians), cos * Math.sin(lng * radians), Math.sin(lat * radians)];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rank = (a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1);

export function airportLevel(altitude, previous) {
    if (previous === undefined) return altitude >= 1.4 ? 0 : altitude >= 0.7 ? 1 : 2;
    if (previous === 0 && altitude < 1.26) return altitude < 0.63 ? 2 : 1;
    if (previous === 1 && altitude > 1.54) return 0;
    if (previous === 1 && altitude < 0.63) return 2;
    if (previous === 2 && altitude > 0.77) return altitude > 1.54 ? 0 : 1;
    return previous;
}

export function buildAirportGrid(airports) {
    const cells = new Map();
    for (const airport of airports) {
        const lng = ((airport.lng + 180) % 360 + 360) % 360 - 180;
        const x = Math.floor((lng + 180) / cellSize);
        const y = Math.min(35, Math.floor((airport.lat + 90) / cellSize));
        const key = y * 72 + x;
        if (!cells.has(key)) {
            cells.set(key, {
                direction: unit(y * cellSize - 90 + cellSize / 2, x * cellSize - 180 + cellSize / 2),
                points: []
            });
        }
        cells.get(key).points.push({ airport, direction: unit(airport.lat, lng) });
    }
    for (const cell of cells.values()) cell.points.sort((a, b) => rank(a.airport, b.airport));
    return [...cells.values()];
}

export function visibleAirportMarkers(grid, camera, level, project) {
    if (!(camera.width > 0 && camera.height > 0 && camera.altitude > 0)) return [];
    const direction = unit(camera.lat, camera.lng);
    // The cap tests use unit vectors, so longitude wrap and the poles need no special boxes.
    const horizon = 1 / (1 + camera.altitude);
    const cellHorizon = Math.cos(Math.acos(horizon) + cellSize * radians);
    const pixels = [56, 48, 38][level];
    const cellBudget = [6, 12, 30][level];
    const groups = new Map();
    for (const cell of grid) {
        if (dot(cell.direction, direction) < cellHorizon) continue;
        // Limit per-cell work at wide views; search still uses the full catalog.
        let visible = 0;
        for (const { airport, direction: airportDirection } of cell.points) {
            if (dot(airportDirection, direction) < horizon) continue;
            const { x, y } = project(airport);
            if (!(x >= 0 && x < camera.width && y >= 0 && y < camera.height)) continue;
            const key = `${Math.floor(x / pixels)}:${Math.floor(y / pixels)}`;
            const group = groups.get(key);
            if (!group) groups.set(key, { airport, members: [airport] });
            else {
                group.members.push(airport);
                if (rank(airport, group.airport) < 0) group.airport = airport;
            }
            if (++visible >= cellBudget) break;
        }
    }
    // Round-robin across screen regions prevents dense metros consuming the global budget.
    const regions = new Map();
    for (const [key, group] of groups) {
        const [x, y] = key.split(":").map(Number);
        const region = `${Math.floor(x / 3)}:${Math.floor(y / 3)}`;
        if (!regions.has(region)) regions.set(region, []);
        regions.get(region).push(group);
    }
    const lanes = [...regions.values()];
    for (const lane of lanes) lane.sort((a, b) => rank(a.airport, b.airport));
    const markers = [];
    for (let round = 0; markers.length < markerLimits[level]; round++) {
        let added = false;
        for (const lane of lanes) {
            if (!lane[round]) continue;
            const { airport, members } = lane[round];
            const count = members.length;
            markers.push(count > 1 ? {
                ...airport, id: `cluster:${level}:${airport.id}`, clusterCount: count, clusterLevel: level,
                members,
                name: `At least ${count} nearby facilities`
            } : airport);
            added = true;
            if (markers.length === markerLimits[level]) break;
        }
        if (!added) break;
    }
    return markers;
}

export function filterAirportGrid(grid, mode) {
    if (mode === "all") return grid;
    if (!airportVisibilityModes.includes(mode)) throw Error("Unknown airport visibility mode.");
    return grid.flatMap(cell => {
        const scheduled = cell.points.filter(({ airport }) => airport.scheduledService);
        let points = scheduled;
        if (mode === "popular") {
            const major = scheduled.filter(({ airport }) =>
                airport.type === "large_airport" || airport.type === "medium_airport");
            // Keep one scheduled facility in cells with no larger scheduled airport.
            points = major.length ? major : scheduled.slice(0, 1);
        }
        return points.length ? [{ ...cell, points }] : [];
    });
}

export function clusterFocusAltitude(level, altitude) {
    return altitude <= 0.46 ? null : Math.max(0.45, Math.min(altitude - 0.08, [1.05, 0.58, 0.45][level]));
}

export function startAirportLod(camera, airports, render, initialMode = "all") {
    const grid = buildAirportGrid(airports);
    const grids = new Map([["all", grid]]);
    const modeAirports = new Map();
    let mode = initialMode;
    function modeGrid() {
        if (!grids.has(mode)) grids.set(mode, filterAirportGrid(grid, mode));
        return grids.get(mode);
    }
    function visibleAirports() {
        if (!modeAirports.has(mode)) {
            modeAirports.set(mode, modeGrid().flatMap(cell => cell.points.map(({ airport }) => airport)));
        }
        return modeAirports.get(mode);
    }
    let level, timer, previous = "", generation = 0, lastRotation = 0;
    function update(request) {
        if (request !== generation) return;
        const view = camera.read();
        level = airportLevel(view.altitude, level);
        const start = performance.now();
        const points = visibleAirportMarkers(modeGrid(), view, level, camera.projector(view));
        // Keep a bounded set of entries available to local DevTools.
        if (performance.getEntriesByName("lily-pad:lod-selection").length >= 120) {
            performance.clearMeasures("lily-pad:lod-selection");
        }
        performance.measure("lily-pad:lod-selection", { start, detail: { level, mode, markers: points.length } });
        const signature = `${level}|${points.map(point =>
            point.members ? `${point.id}:${point.members.map(member => member.id).join(",")}` : point.id
        ).join("|")}`;
        if (signature !== previous) {
            previous = signature;
            render(points, level);
        }
    }
    const unsubscribe = camera.subscribe(view => {
        if (view.rotating && performance.now() - lastRotation < 800) return;
        if (view.rotating) lastRotation = performance.now();
        clearTimeout(timer);
        const request = ++generation;
        if (view.rotating) update(request);
        else timer = setTimeout(() => update(request), 200);
    });
    update(generation);
    return {
        setMode(next) {
            if (mode === next || !airportVisibilityModes.includes(next)) return null;
            mode = next;
            clearTimeout(timer);
            update(++generation);
            return visibleAirports();
        },
        visibleAirports,
        dispose() { generation++; clearTimeout(timer); unsubscribe(); }
    };
}
