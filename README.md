# Lily Pad

A Vite airport explorer. The browser loads the checked-in public catalog on demand. Supabase provides database services, and the Vite build uses the public snapshot in Git.

## Local development

Open the checkout in VS Code. With Node.js and npm installed, run `npm ci` on a fresh checkout, then run `npm run dev` and open the localhost URL printed by Vite. For features that use Supabase, configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the ignored `.env.local` file. Keep operator and service-role credentials out of Vite environment files.

Run `npm run build` to validate the catalog and generate `dist/`. Run `node scripts/test-hosted-catalog-preview.mjs` to check the built catalog, lazy loading, search, visibility modes, and clustering.

## Deployment

1. Push an approved commit to `origin/development`. The connected `my-lilypad-travel` Vercel project builds it as a Preview. Use the deployment URL tied to that commit to verify the release pointer and smoke-test the app.
2. When the release is approved for Production, merge the reviewed GitHub pull request from `development` into `main`. Vercel builds `main` for Production using the same build command. GitHub builds serve the committed catalog and perform no Supabase imports or migrations.
3. If a release fails, revert the release commit on the affected branch through the normal review process. Revert the pointer and versioned files together. For an urgent Production rollback, an authorized operator can restore the previous successful deployment in Vercel and then reconcile `main` with a revert. For temporary browser-level fallback, open the site with `?catalog=legacy`.

See [the hosted catalog operator runbook](docs/hosted-catalog-operator.md#refresh-the-public-catalog) for catalog refreshes. Vercel's CSP and catalog cache rules are defined in `vercel.json`.
