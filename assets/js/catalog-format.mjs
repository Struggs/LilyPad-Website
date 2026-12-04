export const LOCAL_NAMESPACE = "lily-pad:local-catalog-verify";
export const HOSTED_NAMESPACE = "lily-pad:hosted:kaygdwqsbsirhuhppblk";
export const HOSTED_CATALOG_BASE = "/data/hosted-catalog/";
export const HOSTED_CATALOG_POINTER = "/data/catalog-release.json";
export const CATALOG_SCHEMA_VERSION = 2;
export const detailChunkKey = id => ((BigInt(id) - 1n) / 512n).toString();
export const facilityPriorities = Object.freeze({
    large_airport: 60, medium_airport: 50, small_airport: 40, seaplane_base: 30,
    heliport: 20, balloonport: 10, unknown: 0
});
export const scheduledPriorityBoost = 5;

export function releaseIdentity({ schemaVersion, namespace, artifacts }) {
    return JSON.stringify({ schemaVersion, namespace, artifacts });
}
