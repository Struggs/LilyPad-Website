import { clusterFocusAltitude } from "./airport-lod.mjs";

function coordinateKey(point) {
    const latitude = Math.round(point.lat * 1e5);
    const longitude = Math.round(point.lng * 1e5);
    return `${latitude}:${Math.abs(latitude) === 9000000 ? 0 : longitude === 18000000 ? -longitude : longitude}`;
}

export function indexOverlappingAirports(points) {
    const index = new Map();
    for (const point of points) {
        const key = coordinateKey(point);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(point);
    }
    return point => index.get(coordinateKey(point)) ?? [point];
}

export function createAirportClusterPicker(catalog, camera, chooseAirport, controls, airports) {
    const overlapIndexes = new WeakMap();
    let overlaps = indexOverlappingAirports(airports);
    const dialog = document.createElement("dialog");
    dialog.className = "airport-cluster-picker";
    const heading = document.createElement("h2");
    heading.id = "airport-cluster-heading";
    dialog.setAttribute("aria-labelledby", heading.id);
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    const list = document.createElement("div");
    list.className = "airport-cluster-options";
    dialog.append(heading, close, list);
    document.body.append(dialog);
    const browse = document.createElement("button");
    browse.type = "button";
    browse.textContent = "⋯";
    browse.setAttribute("aria-label", "Browse visible airport clusters");
    browse.disabled = true;
    controls.append(browse);
    let clusters = [], revision = 0;

    function show(title) {
        revision++;
        heading.textContent = title;
        list.replaceChildren();
        if (!dialog.open) dialog.showModal();
        return revision;
    }

    function option(text, action) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.addEventListener("click", action);
        list.append(button);
    }

    async function facilities(points) {
        const members = [...new Map(points.flatMap(overlaps).map(point => [point.id, point])).values()];
        const request = show("Choose a facility");
        list.textContent = "Loading airport names…";
        const labels = await catalog.labels(members.map(point => point.id)).catch(() => new Map());
        if (!dialog.open || revision !== request) return;
        list.replaceChildren();
        for (const point of members) {
            const label = labels.get(point.id) ?? `Facility ${point.id}`;
            option(label, () => {
                dialog.close();
                chooseAirport(point);
            });
        }
    }

    function select(point) {
        if (point.clusterCount) {
            const target = clusterFocusAltitude(point.clusterLevel, camera.read().altitude);
            if (target === null) void facilities(point.members);
            else {
                dialog.close();
                camera.focus(point, target);
            }
        } else if (overlaps(point).length > 1) {
            void facilities([point]);
        } else {
            chooseAirport(point);
        }
    }

    browse.addEventListener("click", () => {
        show("Visible airport clusters");
        for (const point of clusters) {
            option(`${point.name} · ${point.lat.toFixed(1)}°, ${point.lng.toFixed(1)}°`, () => select(point));
        }
    });
    return {
        select,
        setAirports(airports) {
            revision++;
            dialog.close();
            if (!overlapIndexes.has(airports)) overlapIndexes.set(airports, indexOverlappingAirports(airports));
            overlaps = overlapIndexes.get(airports);
        },
        update(points) {
            clusters = points.filter(point => point.clusterCount);
            browse.disabled = !clusters.length;
        },
        dispose() {
            revision++;
            clusters = [];
            dialog.close();
            dialog.remove();
            browse.remove();
        }
    };
}
