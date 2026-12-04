export const LOCAL_NAMESPACE = "lily-pad:local-catalog-verify";
export const CATALOG_SCHEMA_VERSION = 2;
export const detailChunkKey = id => ((BigInt(id) - 1n) / 512n).toString();

export function releaseIdentity({ schemaVersion, namespace, artifacts }) {
    return JSON.stringify({ schemaVersion, namespace, artifacts });
}
