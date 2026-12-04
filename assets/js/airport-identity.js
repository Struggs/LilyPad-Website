export const LEGACY_CATALOG = "lily-pad:legacy-csv-v1";
const providerPattern = /^ourairports:[1-9]\d*$/;
const legacyPattern = /^legacy:[A-Z0-9]{3}$/;

export function providerReference(sourceAirportId) {
    const reference = `ourairports:${sourceAirportId}`;
    return providerPattern.test(reference) ? reference : null;
}

export function legacyReference(code) {
    const reference = `legacy:${code}`;
    return legacyPattern.test(reference) ? reference : null;
}

export function isAirportReference(reference) {
    return typeof reference === "string"
        && (providerPattern.test(reference) || legacyPattern.test(reference));
}

export function createAirportResolver(namespace, airports, { legacyCodes = null, crosswalk = new Map() } = {}) {
    const byId = new Map();
    const byProvider = new Map();
    for (const airport of airports) {
        if (airport.namespace !== namespace || typeof airport.id !== "string" || !airport.id || byId.has(airport.id)) {
            throw new Error("Airport ID does not uniquely belong to this catalog.");
        }
        byId.set(airport.id, airport);
        if (airport.reference) {
            // Ambiguous provider references must never resolve to the first record.
            byProvider.set(airport.reference, byProvider.has(airport.reference) ? null : airport);
        }
    }
    function get(reference) {
        if (providerPattern.test(reference)) return byProvider.get(reference) ?? null;
        if (!legacyPattern.test(reference)) return null;
        const code = reference.slice("legacy:".length);
        const portable = crosswalk.get(code);
        if (portable) return byProvider.get(portable) ?? null;
        return namespace === LEGACY_CATALOG ? legacyCodes?.get(code) ?? null : null;
    }
    return {
        get,
        byIdentity(identity) {
            return identity?.namespace === namespace && typeof identity.id === "string"
                ? byId.get(identity.id) ?? null : null;
        },
        same(left, right) {
            if (!left || !right) return false;
            if (left === right) return true;
            const airport = get(left);
            return Boolean(airport && airport === get(right));
        }
    };
}
