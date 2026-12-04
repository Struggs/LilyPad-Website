import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import {
    CATALOG_SCHEMA_VERSION, HOSTED_CATALOG_BASE, HOSTED_CATALOG_POINTER, HOSTED_NAMESPACE,
    facilityPriorities, releaseIdentity, scheduledPriorityBoost
} from "./assets/js/catalog-format.mjs";

const approvedRelease = "b7c35dcbab4a2f9bfb19c695a4fa7863542ca782c9ad62b88f2d2239402fa59f";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sha = /^[a-f0-9]{64}$/;

function hostedCatalogAssets() {
    const supplied = process.env.LILYPAD_HOSTED_CATALOG_DIR;
    if (!supplied || !path.isAbsolute(supplied)) throw Error("Set an absolute hosted catalog directory.");
    const directory = realpathSync(supplied);
    const repo = realpathSync(fileURLToPath(new URL(".", import.meta.url)));
    const relative = path.relative(repo, directory);
    if (!relative || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))) {
        throw Error("The hosted release must be outside the repository.");
    }
    function file(name) {
        const location = path.join(directory, name);
        if (realpathSync(location) !== location) throw Error(`Unexpected symlink at ${name}.`);
        return location;
    }
    const manifestName = `manifest.${approvedRelease}.json`;
    const manifestBytes = readFileSync(file(manifestName));
    const manifest = JSON.parse(manifestBytes);
    if (manifest.schemaVersion !== CATALOG_SCHEMA_VERSION || manifest.namespace !== HOSTED_NAMESPACE
        || manifest.version !== approvedRelease || hash(releaseIdentity(manifest)) !== approvedRelease) {
        throw Error("The external release is not the verified hosted catalog.");
    }
    const outputs = new Map([
        [HOSTED_CATALOG_POINTER, manifestBytes],
        [HOSTED_CATALOG_BASE + manifestName, manifestBytes]
    ]);
    const service = new Map();
    for (const [key, entry] of Object.entries(manifest.artifacts)) {
        if (!/^(map|routes|search|provider|details-[0-9]+)$/.test(key)
            || !sha.test(entry.sha256) || entry.file !== `${key}.${entry.sha256}.json`) {
            throw Error("Unexpected file in the hosted manifest.");
        }
        const location = file(entry.file);
        const bytes = readFileSync(location);
        if (bytes.length !== entry.rawBytes || hash(bytes) !== entry.sha256) throw Error(`Invalid hosted artifact: ${key}.`);
        if (key.startsWith("details-")) {
            for (const row of JSON.parse(bytes)) service.set(row.id, row.scheduledService);
        }
        outputs.set(HOSTED_CATALOG_BASE + entry.file, bytes);
    }
    // This release encodes the scheduled-service flag in its existing map priority.
    for (const [id, , , type, priority] of JSON.parse(outputs.get(HOSTED_CATALOG_BASE + manifest.artifacts.map.file))) {
        const baseline = facilityPriorities[type];
        if (typeof service.get(id) !== "boolean" || !Number.isInteger(baseline)
            || priority !== baseline + (service.get(id) ? scheduledPriorityBoost : 0)) {
            throw Error("Hosted service flags disagree with map priorities.");
        }
    }
    return outputs;
}

export default defineConfig(({ mode, command }) => {
    const enabled = mode === "catalog-preview"
        || (process.env.LILYPAD_CATALOG_PREVIEW === "1" && process.env.VERCEL_ENV === "preview");
    if (enabled && process.env.VERCEL_ENV === "production") throw Error("Hosted catalog builds are Preview-only.");
    const outputs = enabled ? hostedCatalogAssets() : new Map();
    return {
        define: { "import.meta.env.LILYPAD_HOSTED_PREVIEW": JSON.stringify(enabled) },
        plugins: enabled ? [{
            name: "lily-pad-hosted-catalog-preview",
            configureServer(server) {
                server.middlewares.use((req, res, next) => {
                    const pathname = req.url?.split("?")[0];
                    if (req.method !== "GET" && req.method !== "HEAD") return next();
                    const bytes = outputs.get(pathname);
                    if (!bytes) return next();
                    res.setHeader("Content-Type", "application/json; charset=utf-8");
                    res.setHeader("Cache-Control", pathname === HOSTED_CATALOG_POINTER
                        ? "public, max-age=0, must-revalidate" : "public, max-age=31536000, immutable");
                    res.setHeader("Content-Length", bytes.length);
                    res.end(req.method === "HEAD" ? undefined : bytes);
                });
            },
            generateBundle() {
                for (const [url, bytes] of outputs) {
                    this.emitFile({ type: "asset", fileName: url.slice(1), source: bytes });
                }
            }
        }] : [],
        // Vite's dev server exposes project files by default. Catalog fixtures stay local-only.
        server: enabled && command === "serve" ? {
            fs: { deny: ["**/.env*", "**/*.{crt,pem,conf}", "**/.git/**", "**/data/catalog-build/**"] }
        } : undefined
    };
});
