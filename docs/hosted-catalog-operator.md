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

## Refresh the public catalog

Run the authorized hosted export above into a fresh private directory. A refresh of an already populated database only needs the export. The exporter does not publish anything.

1. Review the new manifest and confirm the hosted namespace shown above. Copy the versioned manifest and the exact files listed in its `artifacts` entries to `public/data/hosted-catalog/`. Replace the previous release files there and copy the versioned manifest byte-for-byte to `public/data/catalog-release.json`. Keep local fixtures, private crosswalks, credentials and backups outside `public/` and Git.
2. Run `npm run build` and `node scripts/test-hosted-catalog-preview.mjs`. The build checks the namespace, release ID, manifest bytes, file allowlist, artifact hashes and map priorities.
3. Commit the pointer and versioned files together. Follow the [GitHub deployment workflow](../README.md#deployment) to verify the `development` Preview before an approved merge into `main`.
