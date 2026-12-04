import { createAirportResolver, LEGACY_CATALOG, legacyReference, providerReference } from "./airport-identity.js";

const LEGACY_CSV_HASH = "4d8e74e53d78bd84107adb5fa14be271f6de920072f20d4779cbbace8b1fcf8a";
const REQUIRED_COLUMNS = [
    "id",
    "iata_code", "icao_code", "name", "latitude_deg", "longitude_deg",
    "municipality", "region_name", "country_name", "score", "type"
];

function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        const next = text[index + 1];

        if (character === '"' && quoted && next === '"') {
            cell += '"';
            index += 1;
        } else if (character === '"') {
            quoted = !quoted;
        } else if (character === "," && !quoted) {
            row.push(cell);
            cell = "";
        } else if ((character === "\n" || character === "\r") && !quoted) {
            if (character === "\r" && next === "\n") index += 1;
            row.push(cell);
            cell = "";
            if (row.some(value => value !== "")) rows.push(row);
            row = [];
        } else {
            cell += character;
        }
    }

    if (cell || row.length) {
        row.push(cell);
        rows.push(row);
    }

    return rows;
}

function validCode(value) {
    return /^[A-Z0-9]{3}$/.test(value);
}

function normalizeAirport(row, columns, isHistoricalSnapshot) {
    const code = (row[columns.iata_code] || "").trim().toUpperCase();
    const lat = Number(row[columns.latitude_deg]);
    const lng = Number(row[columns.longitude_deg]);

    const id = row[columns.id]?.trim();
    const reference = providerReference(id);
    if (!validCode(code) || !reference) return null;
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return null;

    return Object.freeze({
        id, namespace: LEGACY_CATALOG, reference,
        legacyReference: isHistoricalSnapshot ? legacyReference(code) : null,
        code,
        icao: (row[columns.icao_code] || "").trim().toUpperCase(),
        name: (row[columns.name] || "Unknown airport").trim(),
        city: (row[columns.municipality] || "").trim(),
        region: (row[columns.region_name] || "").trim(),
        country: (row[columns.country_name] || "").trim(),
        score: Number(row[columns.score]) || 0,
        type: (row[columns.type] || "").trim(),
        lat,
        lng
    });
}

export async function loadAirports(url) {
    const { rows, isHistoricalSnapshot } = await readAirportCsv(url);
    const columns = csvColumns(rows);
    const deduplicated = new Map();
    for (const row of rows) {
        const airport = normalizeAirport(row, columns, isHistoricalSnapshot);
        if (!airport) continue;
        const current = deduplicated.get(airport.code);
        if (!current || airport.score > current.score) deduplicated.set(airport.code, airport);
    }

    const list = [...deduplicated.values()].sort((a, b) => b.score - a.score);
    return {
        list, byCode: deduplicated,
        resolver: createAirportResolver(LEGACY_CATALOG, list, {
            legacyCodes: isHistoricalSnapshot ? deduplicated : null
        })
    };
}

async function readAirportCsv(url) {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Airport database returned HTTP ${response.status}.`);

    const bytes = await response.arrayBuffer();
    const digest = globalThis.crypto?.subtle && await crypto.subtle.digest("SHA-256", bytes);
    const hash = digest && Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const isHistoricalSnapshot = hash === LEGACY_CSV_HASH;
    return { rows: parseCsv(new TextDecoder().decode(bytes)), isHistoricalSnapshot };
}

function csvColumns(rows) {
    const headers = rows.shift();
    if (!headers) throw new Error("Airport database is empty.");

    const columns = Object.fromEntries(headers.map((name, index) => [name, index]));
    const missing = REQUIRED_COLUMNS.filter(name => columns[name] === undefined);
    if (missing.length) throw new Error(`Airport database is missing: ${missing.join(", ")}.`);

    return columns;
}

export async function loadLegacyIdentityCandidates() {
    const { rows, isHistoricalSnapshot } = await readAirportCsv("/data/world-airports.csv");
    if (!isHistoricalSnapshot) return new Map();
    const columns = csvColumns(rows);
    const candidates = new Map();
    for (const row of rows) {
        const code = row[columns.iata_code]?.trim();
        if (!validCode(code)) continue;
        const airport = normalizeAirport(row, columns, true);
        candidates.set(code, candidates.has(code) || !airport ? null : {
            ...airport, sourceIdent: row[columns.ident]?.trim()
        });
    }
    return candidates;
}
