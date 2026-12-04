import { CATALOG_SCHEMA_VERSION, LOCAL_NAMESPACE, HOSTED_NAMESPACE, HOSTED_CATALOG_BASE,
    HOSTED_CATALOG_POINTER, detailChunkKey, facilityPriorities, releaseIdentity, scheduledPriorityBoost } from "./catalog-format.mjs";
import { indexAirportSearch } from "./catalog-search.mjs";

const base = "/data/catalog-build/";
const hashPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[1-9]\d*$/;
const legacyHash = "4d8e74e53d78bd84107adb5fa14be271f6de920072f20d4779cbbace8b1fcf8a";
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");

export function openLocalCatalog(fetcher = fetch) {
    return openCatalog(fetcher, base, base + "manifest.local.json", LOCAL_NAMESPACE);
}

async function legacyCandidates() {
    return (await import("./airports.js")).loadLegacyIdentityCandidates();
}

export function openHostedCatalog(fetcher = fetch, loadLegacyCandidates = legacyCandidates) {
    return openCatalog(fetcher, HOSTED_CATALOG_BASE, HOSTED_CATALOG_POINTER, HOSTED_NAMESPACE, loadLegacyCandidates);
}

async function openCatalog(fetcher, artifactBase, pointer, namespace, loadLegacyCandidates) {
    async function response(file, options) {
        const result = await fetcher(file, { ...options, redirect: "error" });
        if (!result.ok) throw Error(`Catalog request failed (${result.status}).`);
        return result;
    }
    const manifest = await (await response(pointer, { cache: "no-cache" })).json();
    if (manifest.schemaVersion !== CATALOG_SCHEMA_VERSION || manifest.namespace !== namespace
        || !manifest.artifacts || !hashPattern.test(manifest.version)
        || await digest(new TextEncoder().encode(releaseIdentity(manifest))) !== manifest.version) {
        throw Error("Catalog namespace or release version does not match.");
    }
    const cache = new Map();
    async function artifact(name) {
        if (!cache.has(name)) {
            const entry = manifest.artifacts[name];
            if (!entry || !hashPattern.test(entry.sha256) || entry.file !== `${name}.${entry.sha256}.json`) {
                throw Error(`Missing or invalid catalog artifact: ${name}.`);
            }
            // Bound the chunk cache while retaining the release's small shared indexes.
            if (name.startsWith("details-")) {
                const chunks = [...cache.keys()].filter(key => key.startsWith("details-"));
                if (chunks.length >= 24) cache.delete(chunks[0]);
            }
            const pending = (async () => {
                const bytes = await (await response(artifactBase + entry.file)).arrayBuffer();
                if (bytes.byteLength !== entry.rawBytes || await digest(bytes) !== entry.sha256) {
                    throw Error(`Catalog integrity check failed: ${name}.`);
                }
                const rows = JSON.parse(new TextDecoder().decode(bytes));
                if (!Array.isArray(rows) || rows.length !== entry.records) throw Error(`Invalid catalog records: ${name}.`);
                return rows;
            })();
            cache.set(name, pending);
            pending.catch(() => { if (cache.get(name) === pending) cache.delete(name); });
        }
        return cache.get(name);
    }

    const points = new Map((await artifact("map")).map(([id, lat, lng, type, score]) => [
        id, { id, lat: lat / 100000, lng: lng / 100000, type, score, namespace: manifest.namespace,
            scheduledService: score === facilityPriorities[type] + scheduledPriorityBoost,
            release: manifest.version, code: "", name: "Airport" }
    ]));
    let providerIndex, legacyIndex, searchEngine, searchRowsById, routes;
    let disposeWorker = () => {};
    let disposed = false;
    const hydrated = new Map();
    const references = new Map();

    function searchRows() {
        searchRowsById ??= artifact("search").then(rows => new Map(rows.map(row => [row[0], row])));
        return searchRowsById;
    }

    async function detail(id) {
        if (!idPattern.test(id ?? "")) return null;
        const key = `details-${detailChunkKey(id)}`;
        if (!manifest.artifacts[key]) return null;
        const row = (await artifact(key)).find(item => item.id === id);
        if (!row) return null;
        const airport = {
            ...row, namespace: manifest.namespace, release: manifest.version,
            reference: `ourairports:${row.sourceAirportId}`,
            lat: row.latitude, lng: row.longitude, code: row.iata ?? "", icao: row.icao ?? "",
            city: row.municipality ?? "", operationalStatus: row.status
        };
        return airport;
    }

    async function hydrate(reference) {
        if (!reference || references.has(reference)) return references.get(reference) ?? null;
        let portable = reference;
        let historicalCandidate;
        if (/^legacy:[A-Z0-9]{3}$/.test(reference)) {
            const code = reference.slice(7);
            if (loadLegacyCandidates) {
                legacyIndex ??= loadLegacyCandidates().catch(() => new Map());
                historicalCandidate = (await legacyIndex).get(code);
                portable = historicalCandidate?.reference;
            } else {
                legacyIndex ??= response(base + "legacy-airport-crosswalk.private.json").then(r => r.json()).catch(() => null);
                const crosswalk = await legacyIndex;
                portable = crosswalk?.legacySha256 === legacyHash ? crosswalk.mappings?.[code] : null;
            }
        }
        if (!/^ourairports:[1-9]\d*$/.test(portable ?? "")) return null;
        providerIndex ??= artifact("provider").then(rows => new Map(rows));
        const id = (await providerIndex).get(portable.slice(12));
        const airport = await detail(id);
        if (airport?.reference !== portable) return null;
        if (historicalCandidate && (historicalCandidate.country !== airport.country
            || Math.abs(historicalCandidate.lat - airport.lat) >= 0.1
            || Math.abs(historicalCandidate.lng - airport.lng) >= 0.1
            || (historicalCandidate.sourceIdent !== airport.sourceIdent && historicalCandidate.name !== airport.name))) return null;
        hydrated.set(id, airport);
        references.set(airport.reference, airport);
        references.set(reference, airport);
        return airport;
    }

    async function search(query) {
        const historical = query.trim().match(/^history:\s*(?:ourairports:)?([1-9]\d*)$/i);
        if (historical) {
            const airport = await hydrate(`ourairports:${historical[1]}`);
            return airport ? [airport] : [];
        }
        searchEngine ??= searchRows().then(byId => {
            if (disposed) throw Error("Catalog session ended.");
            const rows = [...byId.values()];
            if (typeof Worker !== "function") return { find: indexAirportSearch(rows), byId };
            const worker = new Worker(new URL("./catalog-search.worker.mjs", import.meta.url), { type: "module" });
            const requests = new Map();
            let sequence = 0;
            let workerFailed = false;
            let fallback;
            const findLocally = query => (fallback ??= indexAirportSearch(rows))(query);
            worker.onerror = () => {
                workerFailed = true;
                worker.terminate();
                for (const { query, resolve } of requests.values()) resolve(findLocally(query));
                requests.clear();
            };
            worker.onmessage = ({ data }) => {
                requests.get(data.id)?.resolve(data.ids);
                requests.delete(data.id);
            };
            disposeWorker = () => {
                worker.terminate();
                for (const { resolve } of requests.values()) resolve([]);
                requests.clear();
            };
            worker.postMessage({ rows });
            return { byId, find: query => workerFailed ? findLocally(query) : new Promise(resolve => {
                const id = ++sequence;
                requests.set(id, { query, resolve });
                worker.postMessage({ id, query });
            }) };
        });
        const { find, byId } = await searchEngine;
        return (await find(query)).map(id => {
            const row = byId.get(id);
            return { ...points.get(id), name: row[1], city: row[2] ?? "", country: row[3],
                region: row[5] ?? "", code: row[6] ?? "", icao: row[7] ?? "",
                reference: `ourairports:${row[9]}` };
        });
    }

    return {
        version: manifest.version, namespace: manifest.namespace,
        count: points.size,
        mapPoints: () => points.values(),
        dispose() {
            disposed = true;
            disposeWorker();
            cache.clear();
            hydrated.clear();
            references.clear();
        },
        async labels(ids) {
            const rows = await searchRows();
            return new Map(ids.flatMap(id => {
                const row = rows.get(id);
                return row ? [[id, row[6] ? `${row[1]} (${row[6]})` : `${row[1]} · ${row[8]}`]] : [];
            }));
        },
        hydrate, search,
        remember(airport) {
            if (airport?.namespace !== manifest.namespace || airport.release !== manifest.version) return;
            hydrated.set(airport.id, airport);
            references.set(airport.reference, airport);
        },
        get: reference => references.get(reference) ?? null,
        same(left, right) {
            if (!left || !right) return false;
            const leftAirport = references.get(left);
            return left === right || Boolean(leftAirport && leftAirport.id === references.get(right)?.id);
        },
        byIdentity(identity) {
            return identity?.namespace === manifest.namespace && identity.release === manifest.version
                ? hydrated.get(identity.id) ?? points.get(identity.id) ?? null : null;
        },
        async select(identity) {
            if (identity?.namespace !== manifest.namespace || identity.release !== manifest.version) return null;
            return hydrated.get(identity.id) ?? detail(identity.id);
        },
        async destinations(airport) {
            if (airport.namespace !== manifest.namespace || airport.release !== manifest.version) return [];
            routes ??= artifact("routes").then(rows => {
                const grouped = new Map();
                for (const [origin, destination] of rows) {
                    if (!points.has(origin) || !points.has(destination)) throw Error("Catalog route references an unknown airport.");
                    if (!grouped.has(origin)) grouped.set(origin, []);
                    grouped.get(origin).push(destination);
                }
                return grouped;
            });
            const ids = (await routes).get(airport.id) ?? [];
            const destinations = await Promise.all(ids.map(detail));
            if (destinations.some(item => !item)) throw Error("Missing sample route detail.");
            return destinations;
        }
    };
}
