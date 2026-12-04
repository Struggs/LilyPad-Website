import { spawnSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { localSql } from "./catalog-support.mjs";

export const hostedProject = "kaygdwqsbsirhuhppblk";
const repository = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const localOutput = new URL("../data/catalog-build/", import.meta.url);

export function parseOperator(kind, args) {
    const [mode, ...flags] = args;
    if (flags.length === 0 && ["--validate", kind === "import" ? "--apply-local" : "--write-local"].includes(mode)) {
        return { mode, hosted: false, sql: localSql, output: localOutput };
    }
    const hostedMode = kind === "import" ? "--apply-hosted" : "--write-hosted";
    const expected = ["--project-ref", hostedProject, ...(kind === "import"
        ? ["--confirm-hosted-apply", hostedProject] : [])];
    if (mode !== hostedMode || JSON.stringify(flags) !== JSON.stringify(expected)) {
        throw Error(`Choose --validate, the local mode, or ${hostedMode} ${expected.join(" ")}.`);
    }
    return { mode, hosted: true, sql: hostedSql };
}

export function externalPath(variable, directory = false) {
    const supplied = process.env[variable];
    if (!supplied || !path.isAbsolute(supplied)) throw Error(`${variable} must name an existing private path outside the repository.`);
    let target;
    try { target = realpathSync(supplied); } catch {
        throw Error(`${variable} could not be resolved.`);
    }
    const relative = path.relative(repository, target);
    if (!relative || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))) {
        throw Error(`${variable} must be outside the repository.`);
    }
    const info = statSync(target);
    if (directory ? !info.isDirectory() : !info.isFile()) throw Error(`${variable} has the wrong path type.`);
    // Windows libpq does not enforce Unix password-file permissions.
    if (process.platform !== "win32" && variable === "LILYPAD_DB_PASSFILE" && (info.mode & 0o077)) {
        throw Error("Restrict the operator password file to its owner before connecting.");
    }
    if (process.platform === "win32" && variable === "LILYPAD_DB_PASSFILE") {
        const acl = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
            $ErrorActionPreference = 'Stop'
            $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
            $allowed = @($owner, 'S-1-5-18', 'S-1-5-32-544')
            $rules = (Get-Acl -LiteralPath $env:LILYPAD_CHECK_ACL).GetAccessRules(
                $true, $true, [Security.Principal.SecurityIdentifier])
            if ($rules | Where-Object { $_.AccessControlType -eq 'Allow' -and
                $_.IdentityReference.Value -notin $allowed -and
                ($_.FileSystemRights -band [Security.AccessControl.FileSystemRights]::ReadData) }) { exit 1 }
        `], { env: { ...process.env, LILYPAD_CHECK_ACL: target }, stdio: "ignore" });
        if (acl.error || acl.status !== 0) throw Error("Restrict the operator password file to the current account before connecting.");
    }
    return target;
}

export function hostedConnection(caFile, passFile, inherited = process.env) {
    const env = Object.fromEntries(Object.entries(inherited).filter(([key]) => !/^PG/i.test(key)));
    Object.assign(env, { PGSSLROOTCERT: caFile, PGPASSFILE: passFile,
        PGSSLMODE: "verify-full", PGGSSENCMODE: "disable", PGCONNECT_TIMEOUT: "10" });
    return { env, args: [
        "-X", "-w", "-qAt", "--host", `db.${hostedProject}.supabase.co`,
        "--port", "5432", "--username", "postgres", "--dbname", "postgres",
        "-v", "ON_ERROR_STOP=1"
    ] };
}

const connectionGuard = `
    do $catalog_guard$
    begin
      if current_database() <> 'postgres' or session_user <> 'postgres'
        or not exists (select 1 from pg_catalog.pg_stat_ssl where pid = pg_backend_pid() and ssl)
        or pg_is_in_recovery() then
        raise exception 'Unexpected hosted connection';
      end if;
    end
    $catalog_guard$;
`;

function hostedSql(sql) {
    const { args, env } = hostedConnection(externalPath("LILYPAD_DB_CA_FILE"), externalPath("LILYPAD_DB_PASSFILE"));
    const result = spawnSync("psql", args, {
        env, input: connectionGuard + sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024
    });
    // libpq errors can include credential-file paths or connection details.
    if (result.error || result.status !== 0) throw Error("Hosted SQL failed. No connection diagnostics were printed.");
    return result.stdout;
}
