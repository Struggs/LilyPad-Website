import { readFileSync } from 'node:fs';
import { readCsv, readJson, sha256, sourceDirectory, sqlJson } from './catalog-support.mjs';
import { parseOperator } from './catalog-operator.mjs';

const operator = parseOperator("import", process.argv.slice(2));

const manifest = readJson(new URL('manifest.json', sourceDirectory));
function source(name, columns) {
    const file = manifest.files.find(entry => entry.name === name);
    const expectedUrl = `https://raw.githubusercontent.com/davidmegginson/ourairports-data/${manifest.revision}/${name}`;
    if (!/^[a-f0-9]{40}$/.test(manifest.revision) || file?.url !== expectedUrl) throw Error(`Unpinned source: ${name}`);
    const bytes = readFileSync(new URL(name, sourceDirectory));
    if (sha256(bytes) !== file.sha256) throw Error(`Checksum mismatch: ${name}`);
    return readCsv(bytes, columns);
}

function uniqueMap(records, key) {
    const map = new Map();
    for (const record of records) {
        const value = record[key];
        if (!value || map.has(value)) throw Error(`Missing or duplicate ${key}: ${value}`);
        map.set(value, record);
    }
    return map;
}

const countries = uniqueMap(source('countries.csv', ['code', 'name']), 'code');
const regions = uniqueMap(source('regions.csv', ['code', 'name', 'iso_country']), 'code');
const rows = source('airports.csv', [
    'id', 'ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'iso_region',
    'municipality', 'scheduled_service', 'icao_code', 'iata_code', 'gps_code', 'local_code'
]);
uniqueMap(rows, 'ident');
const priorities = { large_airport: 60, medium_airport: 50, small_airport: 40, seaplane_base: 30, heliport: 20, balloonport: 10, unknown: 0 };
const bySourceId = new Map();
const activeCodes = new Set();
const types = {};
const airports = rows.map(row => {
    const id = Number(row.id);
    const lat = Number(row.latitude_deg);
    const lng = Number(row.longitude_deg);
    const closed = ['closed', 'closed_airport'].includes(row.type);
    const type = closed ? 'unknown' : row.type;
    const country = countries.get(row.iso_country);
    const region = regions.get(row.iso_region);
    if (!/^\d+$/.test(row.id) || !Number.isSafeInteger(id) || id <= 0 || bySourceId.has(id)
        || !row.ident || !row.name || !row.latitude_deg || !row.longitude_deg
        || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
        || !Object.hasOwn(priorities, type) || !['yes', 'no'].includes(row.scheduled_service)
        || (row.iata_code && !/^[A-Z]{3}$/.test(row.iata_code))
        || (row.icao_code && !/^[A-Z]{4}$/.test(row.icao_code))
        || !/^[A-Z]{2}$/.test(row.iso_country) || !country?.name || !region?.name
        || region.iso_country !== row.iso_country) {
        throw Error(`Invalid airport source record ${row.id} (${row.ident}); review the pinned source`);
    }
    if (row.iata_code && activeCodes.has(row.iata_code)) throw Error(`Duplicate IATA code: ${row.iata_code}`);
    if (row.iata_code) activeCodes.add(row.iata_code);
    const airport = {
        source_airport_id: id, source_ident: row.ident, source_type: row.type,
        iata_code: row.iata_code || null, icao_code: row.icao_code || null,
        gps_code: row.gps_code || null, local_code: row.local_code || null,
        name: row.name, airport_type: type, operational_status: closed ? 'closed' : 'unknown',
        municipality: row.municipality || null, region_name: region.name,
        country_name: country.name, iso_country: row.iso_country, iso_region: row.iso_region,
        scheduled_service: row.scheduled_service === 'yes', latitude_deg: lat, longitude_deg: lng,
        display_priority: priorities[type] + (row.scheduled_service === 'yes' ? 5 : 0), catalog_active: true
    };
    types[row.type] = (types[row.type] ?? 0) + 1;
    bySourceId.set(id, airport);
    return airport;
});

// Verify the legacy route endpoints by their original provider IDs, not just IATA.
const legacy = readCsv(readFileSync(new URL('../public/data/world-airports.csv', import.meta.url)), ['id', 'ident', 'iata_code']);
const legacyByCode = uniqueMap(legacy.filter(row => row.iata_code), 'iata_code');
function endpoint(code) {
    const previous = legacyByCode.get(code);
    const current = bySourceId.get(Number(previous?.id));
    if (current?.iata_code !== code || current.operational_status === 'closed') {
        throw Error(`Sample route endpoint requires review: ${code}`);
    }
    return current.source_airport_id;
}

const routes = Object.entries(readJson(new URL('../public/data/routes.json', import.meta.url))).flatMap(([origin, destinations]) => {
    if (!Array.isArray(destinations) || new Set(destinations).size !== destinations.length || destinations.includes(origin)) {
        throw Error(`Invalid sample routes from ${origin}`);
    }
    return destinations.map((destination, index) => ({
        origin: endpoint(origin), destination: endpoint(destination), display_order: index + 1
    }));
});
const inventory = {
    revision: manifest.revision, airports: airports.length, countries: countries.size, regions: regions.size,
    withIata: activeCodes.size, withoutIata: airports.length - activeCodes.size,
    scheduledService: airports.filter(row => row.scheduled_service).length,
    closed: airports.filter(row => row.operational_status === 'closed').length,
    types, sampleConnections: routes.length
};
if (operator.hosted && (inventory.revision !== '4834fe2a5dc1479597361b42f1855ba458c4c80c'
    || inventory.airports !== 86436 || inventory.closed !== 13712 || inventory.withoutIata !== 77382
    || inventory.scheduledService !== 4338 || inventory.sampleConnections !== 66)) {
    throw Error('The input does not match the approved hosted import inventory.');
}
console.log(JSON.stringify(inventory));

if (operator.mode !== '--validate') {
    const columns = Object.keys(airports[0]);
    const assignments = columns.filter(name => name !== 'source_airport_id')
        .map(name => `${name} = excluded.${name}`).join(', ');
    const tuple = alias => columns.map(name => `${alias}.${name}`).join(', ');
    console.log(operator.sql(`
        begin;
        lock table public.airports, public.routes in share row exclusive mode;
        create temporary table incoming_airports on commit drop as
          select ${columns.join(', ')}
          from jsonb_populate_recordset(null::public.airports, ${sqlJson(airports)}::jsonb);
        alter table incoming_airports add primary key (source_airport_id);
        update public.airports a set catalog_active = false
          where a.catalog_active and not exists (
            select 1 from incoming_airports i where i.source_airport_id = a.source_airport_id
          );
        -- Release old assignments before upserting so two facilities can swap codes.
        update public.airports a set iata_code = null from incoming_airports i
          where a.source_airport_id = i.source_airport_id and a.iata_code is distinct from i.iata_code;
        with changes as (
          insert into public.airports as a (${columns.join(', ')})
          select ${tuple('i')} from incoming_airports i
          left join public.airports existing on existing.source_airport_id = i.source_airport_id
          where existing.id is null or (${tuple('existing')}) is distinct from (${tuple('i')})
          order by i.source_airport_id
          on conflict (source_airport_id) do update set ${assignments}
          where (${tuple('a')}) is distinct from (${tuple('excluded')})
          returning id
        ) select json_build_object('airportRowsUpserted', count(*)) from changes;
        create temporary table incoming_routes on commit drop as
          select a.id as origin_airport_id, b.id as destination_airport_id, r.display_order
          from jsonb_to_recordset(${sqlJson(routes)}::jsonb) as r(origin bigint, destination bigint, display_order smallint)
          left join public.airports a on a.source_airport_id = r.origin and a.catalog_active
          left join public.airports b on b.source_airport_id = r.destination and b.catalog_active;
        alter table incoming_routes add primary key (origin_airport_id, destination_airport_id);
        do $body$
        begin
          if exists (select * from incoming_routes except select * from public.routes)
             or exists (select * from public.routes except select * from incoming_routes) then
            delete from public.routes;
            insert into public.routes select * from incoming_routes;
          end if;
        end
        $body$;
        ${operator.hosted ? `
        do $verify_inventory$
        begin
          if not exists (
            select 1 from public.airports
            having count(*) = ${inventory.airports}
              and count(*) filter (where catalog_active) = ${inventory.airports}
              and count(*) filter (where operational_status <> 'closed') = ${inventory.airports - inventory.closed}
              and count(*) filter (where operational_status = 'closed') = ${inventory.closed}
              and count(*) filter (where iata_code is null) = ${inventory.withoutIata}
              and count(*) filter (where scheduled_service) = ${inventory.scheduledService}
          ) or (select count(*) from public.routes) <> ${inventory.sampleConnections}
            or exists (
              select * from public.routes except select * from incoming_routes
            ) then
            raise exception 'Hosted catalog inventory differs from the approved import';
          end if;
        end
        $verify_inventory$;
        ` : ''}
        commit;
    `).trim());
}
