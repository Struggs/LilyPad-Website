import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readCsv, readJson, sha256, sourceDirectory } from "./catalog-support.mjs";

const legacyFile = new URL("../public/data/world-airports.csv", import.meta.url);
const legacy = readFileSync(legacyFile);
const legacyHash = "4d8e74e53d78bd84107adb5fa14be271f6de920072f20d4779cbbace8b1fcf8a";
if (sha256(legacy) !== legacyHash) throw Error("Historical CSV checksum does not match.");

const manifest = readJson(new URL("manifest.json", sourceDirectory));
const officialFile = manifest.files.find(file => file.name === "airports.csv");
const official = readFileSync(new URL("airports.csv", sourceDirectory));
if (sha256(official) !== officialFile.sha256) throw Error("Official CSV checksum does not match.");

const columns = ["id", "ident", "name", "iata_code", "iso_country", "latitude_deg", "longitude_deg"];
const officialById = new Map();
for (const row of readCsv(official, columns)) {
    if (officialById.has(row.id)) throw Error("Duplicate official source ID.");
    officialById.set(row.id, row);
}
const legacyCodes = new Map();
for (const row of readCsv(legacy, columns)) {
    if (!/^[A-Z0-9]{3}$/.test(row.iata_code)) continue;
    const candidates = legacyCodes.get(row.iata_code) ?? [];
    candidates.push(row);
    legacyCodes.set(row.iata_code, candidates);
}

const mappings = {};
const unresolved = [];
for (const [code, candidates] of [...legacyCodes].sort(([left], [right]) => left.localeCompare(right, "en"))) {
    const [old] = candidates;
    const current = officialById.get(old.id);
    const nearby = current
        && Math.abs(Number(current.latitude_deg) - Number(old.latitude_deg)) < 0.1
        && Math.abs(Number(current.longitude_deg) - Number(old.longitude_deg)) < 0.1;
    if (candidates.length !== 1 || !nearby || old.iso_country !== current.iso_country
        || (old.ident !== current.ident && old.name !== current.name)) {
        unresolved.push(code);
        continue;
    }
    // The original code may have moved. Preserve the verified facility ID.
    mappings[code] = `ourairports:${current.id}`;
}

const output = new URL("../data/catalog-build/", import.meta.url);
mkdirSync(output, { recursive: true });
writeFileSync(new URL("legacy-airport-crosswalk.private.json", output), JSON.stringify({
    schemaVersion: 1, legacySha256: legacyHash, officialRevision: manifest.revision,
    officialSha256: officialFile.sha256, mappings, unresolved
}, null, 2) + "\n");
console.log(JSON.stringify({ verified: Object.keys(mappings).length, unresolved: unresolved.length }));
