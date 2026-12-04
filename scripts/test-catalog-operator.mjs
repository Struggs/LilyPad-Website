import assert from "node:assert/strict";
import path from "node:path";
import { externalPath, hostedConnection, hostedProject, parseOperator } from "./catalog-operator.mjs";

assert.equal(parseOperator("import", ["--validate"]).hosted, false);
assert.equal(parseOperator("export", ["--write-local"]).hosted, false);
assert.throws(() => parseOperator("import", ["--apply-hosted", "--project-ref", hostedProject]));
assert.throws(() => parseOperator("import", ["--apply-local", "--project-ref", hostedProject]));
assert.throws(() => parseOperator("export", ["--write-hosted", "--project-ref", "not-the-approved-ref"]));
assert.equal(parseOperator("import", [
    "--apply-hosted", "--project-ref", hostedProject, "--confirm-hosted-apply", hostedProject
]).hosted, true);
assert.equal(parseOperator("export", ["--write-hosted", "--project-ref", hostedProject]).hosted, true);

const { env, args } = hostedConnection("/private/supabase-ca.pem", "/private/pgpass", {
    PGHOST: "localhost", PGHOSTADDR: "127.0.0.1", PGSSLMODE: "disable",
    pgoptions: "-c ssl=off", PGPASSWORD: "synthetic-test-password", PATH: "/usr/bin"
});
assert.equal(env.PGSSLMODE, "verify-full");
assert.equal(env.PGSSLROOTCERT, "/private/supabase-ca.pem");
assert.equal(env.PGPASSFILE, "/private/pgpass");
for (const key of ["PGHOST", "PGHOSTADDR", "pgoptions", "PGPASSWORD"]) assert.ok(!(key in env));
assert.ok(args.includes(`db.${hostedProject}.supabase.co`));
assert.ok(!args.join(" ").includes("synthetic-test-password"));
process.env.LILYPAD_DB_PASSFILE = path.resolve("package.json");
assert.throws(() => externalPath("LILYPAD_DB_PASSFILE"), /outside the repository/);
delete process.env.LILYPAD_DB_PASSFILE;
assert.throws(() => externalPath("LILYPAD_DB_PASSFILE"), /private path/);
console.log("PASS: local defaults, hosted opt-in, exact target, TLS verification, environment isolation, and credential path guards; no connection made");
