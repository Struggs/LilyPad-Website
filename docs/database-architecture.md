# Lily Pad database architecture

Lily Pad uses one Supabase cloud project and one PostgreSQL application database. PostgreSQL is the authoritative source for airport records, sample connections and signed-in user data. A versioned public catalog will serve the JavaScript and Vite frontend. Globe.gl renders LOD 0–2. Global airport search covers all supported airports independently of camera position or LOD.

## Schema and ownership

| Table | Identity and role |
| --- | --- |
| `airports` | A generated bigint identifies each facility. Its provider record ID provides the unique import key. The airport retains source classification, physical type, operational status, catalog lifecycle, display priority, country and region codes, GPS and local codes, and the source's scheduled-service indicator. |
| `routes` | A directed pair of airport IDs identifies a sample connection. Display order is unique within an origin. These rows provide no evidence of commercial service, fares, schedules, or availability. An airport's scheduled-service flag also makes no claim about any route. |
| `profiles` | The primary key references the Supabase Auth user. Users can create a profile when saving a display name. |
| `itineraries` | A UUID identifies a trip owned by an Auth user. A starting airport can exist before any leg. |
| `itinerary_legs` | Each leg has a stable UUID and a positive position unique within the trip. The same endpoints may appear repeatedly. The departure date can be empty while editing. A leg can use any two distinct airports, including pairs outside the sample route map. |
| `favorites` | The user and airport IDs form the primary key. |

Deleting an itinerary cascades to its legs. Deleting an Auth user cascades to their profile, itineraries, legs and favorites. Referenced airports are protected against deletion. Browser roles can read the public catalog, and only a trusted import role or migration owner writes it. Private rows use owner-scoped RLS, including parent-ownership checks on legs. Browser grants constrain writable columns. Table creation, index creation, grants and RLS are part of one transaction.

## Stable airport IDs and IATA reassignment

- Match imports by the documented provider's `source_airport_id`. Update mutable fields, preserving the database ID. The assumed single-provider identity must be revisited before adding another provider.
- Retire an airport by setting `catalog_active` to false after verifying a complete replacement snapshot. Retain its row and historical references. A partial unique index allows at most one active record for each populated IATA code. The same code can remain on retired records, so every IATA lookup must filter for active rows. Lookup by database ID can still resolve retired airports in saved trips.
- For a reassignment, free the old active code before assigning the new one in the same transaction. Retire a facility only if it actually left the catalog. A facility that remains active can receive a different code or a null code. If an old browser itinerary stores only an IATA code with ambiguous history, ask the user to resolve it before import. Confirm the airport and current code before creating an external booking link for historical records.
- Replace the validated sample route set in the same catalog import transaction. Resolve endpoints to active database IDs and omit inactive endpoints from the published sample routes.

## Catalog release and frontend transition

The official OurAirports snapshot is pinned in [the source manifest](../data/ourairports/manifest.json), with URLs, UTC retrieval time, and SHA-256 for each of its three CSVs. OurAirports publishes the data in the public domain without an accuracy guarantee. The validated snapshot contains 86,436 facilities, 249 countries or territories, and 3,987 regions. It includes 77,382 facilities without IATA and 13,712 closed facilities. All 66 legacy sample connections resolve by original source ID and current IATA code. The repository's earlier CSV remains the existing frontend's input.

The importer checks source hashes before parsing. It resolves country and region labels, preserves the original classification, maps source closure to `operational_status = 'closed'`, and leaves other facilities at `unknown`. The scheduled-service flag and Lily Pad display priority remain independent. It stages a complete snapshot in one transaction, retires absent IDs without deleting them, releases changed IATA assignments before applying new ones, and upserts by source ID. It changes the sample routes only when the verified set differs. It aborts if a legacy route endpoint no longer resolves to the same facility. Do not run this retirement workflow on a partial snapshot.

The exports are read from one PostgreSQL snapshot and contain only explicitly selected public airport and sample-route columns. IDs are JSON strings to preserve bigint precision. Map coordinates use integer units of 1e-5 degrees. Map and search exclude closed or retired facilities, while details retain them for historical lookup. Each artifact is named by its SHA-256, and the versioned manifest records hashes, counts, raw sizes, and estimated compressed sizes. A future publisher can serve these artifacts with immutable caching and a revalidated pointer to the current manifest. The current outputs are ignored under `data/catalog-build/` and are outside Vite's public asset directory.

Version 2 layout and local preview:

- Map tuples contain ID, quantized latitude and longitude, physical type, and display priority.
- Search tuples contain ID, name, municipality, country, country code, region, IATA, ICAO, source identifier, source numeric ID, GPS code, and local code.
- Detail objects contain the display fields, precise coordinates, classification, operational status, catalog lifecycle, scheduled-service flag and the portable OurAirports source ID. Chunks contain at most 512 database IDs from a single numeric range.
- The provider index maps every OurAirports source ID to its database ID, including closed and retired facilities.
- Route tuples contain origin ID, destination ID, and display order. Each route is a sample connection.

Run the Vite development server on loopback and visit `http://127.0.0.1:5173/?local-catalog=1` after generating the local artifacts. That mode accepts only the disposable local catalog namespace, hashes the manifest and each requested artifact, and holds the same release until reload. Search loads on demand and uses a same-origin worker when available. Enter `history:ourairports:<source-id>` for explicit historical lookup. The globe uses 60 temporary background points plus selected and itinerary overlays. The private crosswalk is for loopback migration testing only. The ordinary dev URL and production build use the existing CSV and JSON. No local catalog files belong in a deployed build.

Keep the existing CSV, JSON and browser itinerary storage until the catalog adapter and authenticated storage pass parity checks. Preserve the current search ranking and route order. Keep the search index independent of visible map markers. In the signed-in itinerary UI, use the stable leg ID for updates and removals so editing one repeated segment does not affect another. Preserve guest storage and make importing it into an account an explicit action. PostGIS-backed viewport queries, MapLibre and vector tiles are deferred.

## Local verification

The migration and tests target the disposable local Supabase stack. They require the Supabase CLI and a Docker-compatible runtime. Start the stack with `supabase start`. Confirm the database target is local and inspect its data before resetting. With CLI 3.5.0, `supabase db reset --no-seed` defaults to the local stack. Use it only after confirming that the local data can be discarded. No cloud login or project link is needed.

Automatic seeding is disabled and the configuration lists no seed paths. After applying the migration, verify that all six application tables exist and are empty. Explicitly load `supabase/tests/fixtures/catalog.sql` with `psql` on the disposable local database. Expect two fictional airports and one sample connection. The fixture is outside the migration directory and must never be included in a hosted release. Review the hosted dry run to confirm that it lists only the approved migration.

For browser Auth testing, launch Vite with `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. The local Auth site URL is `http://127.0.0.1:5173`. The allowlist includes the exact root URLs for development and the preview on port 4173. Use the local API at `http://127.0.0.1:54321` and a local publishable key through process-scoped Vite environment variables. Keep the hosted environment file and Preview configuration separate from this test. Leave API keys and passwords out of Git and test output.

The test files are plain PostgreSQL assertions. Run each with `psql -X -v ON_ERROR_STOP=1 -f <test-file>` against the database owner's loopback connection, or use the local PostgreSQL container's bundled `psql`. Confirm the local target before running them. These are plain SQL scripts rather than TAP output. They roll back their fixture changes, although identity sequences can advance. The tests require no additional database extension.

- `supabase/tests/database/catalog_integrity.sql` checks refresh identity, active IATA uniqueness, retirement and reassignment, key constraints, repeated legs, and deletion behavior.
- `supabase/tests/database/account_data_rls.sql` checks anonymous privileges, two Auth identities, owner writes, blocked cross-account actions, and catalog write restrictions.

After the SQL scripts pass, test the local Data API using an anonymous client and two actual local Auth sessions. The SQL role checks exercise PostgreSQL policy behavior, while the API checks cover JWT handling and API grants.

## Airport pipeline verification

The current pipeline is local-only. Its database commands target `lilypad_catalog_verify` inside the Windows Docker Desktop `desktop-linux` context and the local Lily Pad database container. The existing local app database is separate. Prepare a disposable copy of the application and Auth schemas, apply the original and follow-up migrations, and use the explicit fixture before the older SQL suites. Remove the fictional fixture rows from the disposable copy before exporting artifacts intended to represent only the pinned provider snapshot.

```sh
node scripts/import-airport-catalog.mjs --validate
node scripts/import-airport-catalog.mjs --apply-local
node scripts/test-airport-catalog-local.mjs
node scripts/export-public-catalog.mjs --validate
node scripts/export-public-catalog.mjs --write-local
```

The validation import mode needs no database connection. Export validation reads PostgreSQL without writing artifacts. The importer regression test requires the imported snapshot and checks that a rejected rewrite rolls back and that IATA and source identifier changes preserve database IDs. Apply neither the migration nor the catalog to the hosted project without separate approval.
