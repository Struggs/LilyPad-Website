# Lily Pad hosted catalog operator

Hosted operation targets only LilyPad-Dev, `kaygdwqsbsirhuhppblk`, at the direct PostgreSQL hostname `db.kaygdwqsbsirhuhppblk.supabase.co`. The scripts require PostgreSQL `psql` on the trusted operator's PATH and do not install it. The direct endpoint may require IPv6. If it is unreachable, stop for review rather than substituting a pooler host.

Set these process-scoped variables from the operator shell. Supply absolute paths outside the checkout and keep their contents out of Vite, Git, and command output.

- `LILYPAD_DB_CA_FILE` points to the trusted Supabase database CA file.
- `LILYPAD_DB_PASSFILE` points to a private libpq password file with a host-specific entry for the project's direct hostname, port 5432, database `postgres`, and user `postgres`. Limit access to the operator account and operating-system administration. On Unix, set mode 0600.
- `LILYPAD_HOSTED_CATALOG_DIR` points to an existing, empty, private directory outside the checkout.

The operator ignores inherited `PG*` settings and uses `sslmode=verify-full`. The fixed hostname and certificate validation identify the endpoint. A SQL guard in the import or export session confirms the database, session user, TLS, and primary server before catalog work starts. The importer is transactional. Errors do not print connection diagnostics. Keep the host backup and a separately authorized rollout plan before applying any changes.

## Commands for a future approved rollout

Validate the pinned source files, identities, coordinates, and sample connections without a database connection:

```powershell
node scripts/import-airport-catalog.mjs --validate
```

After confirming backup recovery and separately approving the schema change, use the exact project and omit seed and role flags:

```powershell
npx supabase@3.5.0 db push --remote=kaygdwqsbsirhuhppblk --dry-run
npx supabase@3.5.0 db push --remote=kaygdwqsbsirhuhppblk
```

Apply the airport import only with separate approval after the second schema migration is verified:

```powershell
node scripts/import-airport-catalog.mjs --apply-hosted --project-ref kaygdwqsbsirhuhppblk --confirm-hosted-apply kaygdwqsbsirhuhppblk
```

Verify counts, the 66 sample edges, and stable IDs before exporting. An authorized export reads one repeatable snapshot and writes a hashed manifest and artifacts with the namespace `lily-pad:hosted:kaygdwqsbsirhuhppblk`:

```powershell
node scripts/export-public-catalog.mjs --write-hosted --project-ref kaygdwqsbsirhuhppblk
```

The exporter does not publish anything. Accept only the hosted namespace and the exact validated release in a separately approved Preview publication step. Local catalogs and private crosswalks stay out of Vercel builds. The legacy loader remains the production entry point until that change is approved.
