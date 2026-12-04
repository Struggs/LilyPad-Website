import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import {
    CATALOG_SCHEMA_VERSION, HOSTED_CATALOG_BASE, HOSTED_CATALOG_POINTER, HOSTED_NAMESPACE,
    facilityPriorities, releaseIdentity, scheduledPriorityBoost
} from "./assets/js/catalog-format.mjs";

const publicAsset = pathname => new URL("./public" + pathname, import.meta.url);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const sha = /^[a-f0-9]{64}$/;

function readPublicFile(pathname) {
    const file = publicAsset(pathname);
    if (!lstatSync(file).isFile()) throw Error(`Expected a regular catalog file: ${pathname}`);
    return readFileSync(file);
}

function validateHostedCatalog() {
    const directory = publicAsset(HOSTED_CATALOG_BASE);
    if (!lstatSync(directory).isDirectory()) throw Error("Expected a public hosted catalog directory.");
    const pointer = readPublicFile(HOSTED_CATALOG_POINTER);
    const manifest = JSON.parse(pointer);
    if (manifest.schemaVersion !== CATALOG_SCHEMA_VERSION || manifest.namespace !== HOSTED_NAMESPACE
        || !sha.test(manifest.version) || hash(releaseIdentity(manifest)) !== manifest.version) {
        throw Error("Invalid public hosted catalog release.");
    }
    const manifestName = `manifest.${manifest.version}.json`;
    if (!pointer.equals(readPublicFile(HOSTED_CATALOG_BASE + manifestName))) {
        throw Error("The public catalog pointer and versioned manifest differ.");
    }
    const expectedFiles = new Set([manifestName]);
    const service = new Map();
    let mapRows;
    for (const [key, entry] of Object.entries(manifest.artifacts)) {
        if (!/^(map|routes|search|provider|details-[0-9]+)$/.test(key)
            || !sha.test(entry.sha256) || entry.file !== `${key}.${entry.sha256}.json`) {
            throw Error("Unexpected file in the hosted manifest.");
        }
        expectedFiles.add(entry.file);
        const bytes = readPublicFile(HOSTED_CATALOG_BASE + entry.file);
        if (bytes.length !== entry.rawBytes || hash(bytes) !== entry.sha256) throw Error(`Invalid hosted artifact: ${key}.`);
        if (key === "map") mapRows = JSON.parse(bytes);
        if (key.startsWith("details-")) {
            for (const row of JSON.parse(bytes)) service.set(row.id, row.scheduledService);
        }
    }
    const files = readdirSync(directory);
    if (files.length !== expectedFiles.size || files.some(file => !expectedFiles.has(file))) {
        throw Error("Unexpected files in the public hosted catalog directory.");
    }
    // This release encodes the scheduled-service flag in its existing map priority.
    for (const [id, , , type, priority] of mapRows) {
        const baseline = facilityPriorities[type];
        if (typeof service.get(id) !== "boolean" || !Number.isInteger(baseline)
            || priority !== baseline + (service.get(id) ? scheduledPriorityBoost : 0)) {
            throw Error("Hosted service flags disagree with map priorities.");
        }
    }
}

export default defineConfig(({ command }) => {
    if (command === "build") validateHostedCatalog();
    return {
        // Keep the localhost fixture available and protect local credentials.
        server: {
            fs: {
                deny: ["**/.env*", "**/*.{crt,pem,key,p12,pfx,cer,der,conf}", "**/.npmrc", "**/.yarnrc.yml", "**/.git/**"]
            }
        }
    };
});
