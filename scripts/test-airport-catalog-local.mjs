import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { localSql } from './catalog-support.mjs';

const importer = new URL('./import-airport-catalog.mjs', import.meta.url);
const importCatalog = () => spawnSync(process.execPath, [fileURLToPath(importer), '--apply-local'], {
    encoding: 'utf8', maxBuffer: 1024 * 1024
});
const state = () => localSql(`
    select md5(string_agg(row(a.id, a.source_airport_id, a.source_ident, a.iata_code)::text,
      ',' order by a.id)) from public.airports a;
    select md5(string_agg(r::text, ',' order by origin_airport_id, display_order)) from public.routes r;
`).trim();

const baseline = state();
// Simulate a reassignment in the disposable clone, including a source identifier change.
const swapCodes = `
    create temporary table original_codes as
      select id, source_ident, iata_code, row_number() over (order by id) as n
      from public.airports where iata_code in ('LHR', 'LAX') and catalog_active;
    do $$ begin
      if (select count(*) from original_codes) <> 2 then raise exception 'Missing test airports'; end if;
    end $$;
    update public.airports set iata_code = null where id in (select id from original_codes);
    update public.airports a set iata_code = other.iata_code, source_ident = other.source_ident
      from original_codes own join original_codes other on own.n <> other.n where a.id = own.id;
`;

try {
    localSql(swapCodes);
    assert.notEqual(state(), baseline, 'Fixture must change assignments');
    const reassigned = state();
    // NOT VALID leaves current rows in place but rejects the next import's rewrite
    // of the swapped identifiers, after the import has started its transaction.
    localSql(`
        alter table public.airports add constraint catalog_test_reject_lhr
          check (iata_code is distinct from 'LHR') not valid;
    `);
    const rejected = importCatalog();
    assert.equal(rejected.status, 1, 'Invalid import should fail');
    assert.match(rejected.stderr, /catalog_test_reject_lhr/);
    assert.equal(state(), reassigned, 'Failed import must roll back code changes and preserve route IDs');
} finally {
    localSql('alter table public.airports drop constraint if exists catalog_test_reject_lhr;');
    const restored = importCatalog();
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(state(), baseline, 'Stable database IDs and original assignments must be restored');
}

const repeated = importCatalog();
assert.equal(repeated.status, 0, repeated.stderr);
assert.match(repeated.stdout, /"airportRowsUpserted"\s*:\s*0/);
assert.equal(state(), baseline);
console.log('PASS: identifier/code reassignment, stable IDs, transactional rollback, and repeated import');
