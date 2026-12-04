import { mkdirSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { localSql, sha256 } from './catalog-support.mjs';
import { CATALOG_SCHEMA_VERSION, LOCAL_NAMESPACE, detailChunkKey, releaseIdentity } from '../assets/js/catalog-format.mjs';

const mode = process.argv[2];
if (process.argv.length !== 3 || !['--validate', '--write-local'].includes(mode)) {
    throw Error('Usage: node scripts/export-public-catalog.mjs --validate | --write-local');
}

// One read-only snapshot, explicit column allowlists, and IDs serialized as strings.
const parts = JSON.parse(localSql(`
    begin isolation level repeatable read read only;
    select json_build_object(
      'map', coalesce((select json_agg(json_build_array(id::text, round(latitude_deg * 100000)::int,
        round(longitude_deg * 100000)::int, airport_type, display_priority) order by id)
        from public.airports where catalog_active and operational_status <> 'closed'), '[]'::json),
      'search', coalesce((select json_agg(json_build_array(id::text, name, municipality,
        country_name, iso_country, region_name, iata_code, icao_code, source_ident,
        source_airport_id::text, gps_code, local_code) order by id)
        from public.airports where catalog_active and operational_status <> 'closed'), '[]'::json),
      'details', coalesce((select json_agg(json_build_object('id', id::text, 'name', name,
        'sourceAirportId', source_airport_id::text,
        'iata', iata_code, 'icao', icao_code, 'sourceIdent', source_ident, 'type', airport_type,
        'sourceType', source_type, 'status', operational_status, 'active', catalog_active,
        'scheduledService', scheduled_service, 'municipality', municipality, 'region', region_name,
        'country', country_name, 'latitude', latitude_deg, 'longitude', longitude_deg) order by id)
        from public.airports), '[]'::json),
      'routes', coalesce((select json_agg(json_build_array(origin_airport_id::text,
        destination_airport_id::text, display_order) order by origin_airport_id, display_order)
        from public.routes), '[]'::json)
    );
    commit;
`));

const ids = new Set(parts.map.map(row => row[0]));
const detailIds = new Set(parts.details.map(row => row.id));
if (!ids.size || ids.size !== parts.map.length || ids.size !== parts.search.length
    || detailIds.size !== parts.details.length || parts.search.some(row => !ids.has(row[0]))
    || [...ids].some(id => !detailIds.has(id))
    || parts.routes.some(([origin, destination]) => !ids.has(origin) || !ids.has(destination))) {
    throw Error('Catalog identity or route references did not validate');
}

const directory = new URL('../data/catalog-build/', import.meta.url);
const manifest = { schemaVersion: CATALOG_SCHEMA_VERSION, namespace: LOCAL_NAMESPACE, artifacts: {} };
const details = new Map();
const provider = [];
for (const row of parts.details) {
    const key = detailChunkKey(row.id);
    if (!details.has(key)) details.set(key, []);
    details.get(key).push(row);
    provider.push([row.sourceAirportId, row.id]);
}
delete parts.details;
parts.provider = provider;
for (const [key, chunk] of details) parts[`details-${key}`] = chunk;
if (mode === '--write-local') mkdirSync(directory, { recursive: true });
for (const [name, rows] of Object.entries(parts)) {
    const bytes = Buffer.from(JSON.stringify(rows));
    const hash = sha256(bytes);
    const file = `${name}.${hash}.json`;
    manifest.artifacts[name] = {
        file, sha256: hash, records: rows.length, rawBytes: bytes.length,
        gzipBytes: gzipSync(bytes).length,
        brotliBytes: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length
    };
    if (mode === '--write-local') writeFileSync(new URL(file, directory), bytes);
}
manifest.version = sha256(releaseIdentity(manifest));
if (mode === '--write-local') {
    const json = JSON.stringify(manifest, null, 2) + '\n';
    writeFileSync(new URL(`manifest.${manifest.version}.json`, directory), json);
    writeFileSync(new URL('manifest.local.json', directory), json);
}
const totals = [...details.keys()].map(key => manifest.artifacts[`details-${key}`]).reduce((sums, chunk) => ({
    chunks: sums.chunks + 1, records: sums.records + chunk.records,
    rawBytes: sums.rawBytes + chunk.rawBytes, gzipBytes: sums.gzipBytes + chunk.gzipBytes,
    brotliBytes: sums.brotliBytes + chunk.brotliBytes
}), { chunks: 0, records: 0, rawBytes: 0, gzipBytes: 0, brotliBytes: 0 });
console.log(JSON.stringify({
    version: manifest.version, namespace: manifest.namespace, map: manifest.artifacts.map,
    search: manifest.artifacts.search, routes: manifest.artifacts.routes,
    provider: manifest.artifacts.provider, details: totals
}, null, 2));
