import { isAirportReference, legacyReference } from "./airport-identity.js";

const storageKey = "lily-pad-saved-travel-v2";

export function createAirportStorage({ getStorage = () => window.localStorage, crosswalk = new Map(), onFailure = () => {} } = {}) {
    let state;
    let writable = true;
    let pending = false;

    function read(key) {
        try {
            return getStorage().getItem(key);
        } catch {
            pending = true;
            return null;
        }
    }

    function parse(value) {
        try { return JSON.parse(value); } catch { return null; }
    }

    function migrateCode(code) {
        const legacy = legacyReference(code);
        const portable = legacy && crosswalk.get(code);
        return typeof portable === "string" && portable.startsWith("ourairports:")
            && isAirportReference(portable) ? portable : legacy;
    }

    function save() {
        try {
            if (!writable) throw Error("Stored document has an unsupported format.");
            getStorage().setItem(storageKey, JSON.stringify(state));
            pending = false;
        } catch {
            pending = true;
            onFailure();
        }
    }

    function isValidDocument(doc) {
        return doc?.version === 2
            && (doc.start === null || isAirportReference(doc.start))
            && Array.isArray(doc.legs) && doc.legs.every(leg =>
                typeof leg?.id === "string" && leg.id && isAirportReference(leg.origin)
                && isAirportReference(leg.destination) && typeof leg.departureDate === "string")
            && new Set(doc.legs.map(leg => leg.id)).size === doc.legs.length
            && Array.isArray(doc.favorites) && doc.favorites.every(isAirportReference);
    }

    function load() {
        if (state) return state;
        const raw = read(storageKey);
        const parsed = parse(raw);
        if (isValidDocument(parsed)) return (state = parsed);
        // An unreadable or newer document is left intact.
        writable = raw === null;
        const oldLegs = parse(read("lily-pad-itinerary"));
        const legs = Array.isArray(oldLegs) ? oldLegs.flatMap((leg, index) => {
            const origin = migrateCode(leg?.origin);
            const destination = migrateCode(leg?.destination);
            return origin && destination ? [{
                id: `legacy-${index}`, origin, destination,
                departureDate: typeof leg.departureDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(leg.departureDate)
                    ? leg.departureDate : ""
            }] : [];
        }) : [];
        const oldFavorites = parse(read("lily-pad-saved-airports"));
        state = {
            version: 2,
            start: migrateCode(read("lily-pad-itinerary-start")) ?? legs[0]?.origin ?? null,
            legs,
            favorites: Array.isArray(oldFavorites) ? [...new Set(oldFavorites.map(migrateCode).filter(Boolean))] : []
        };
        if (pending) writable = false;
        if (!pending && (raw !== null || state.start || legs.length || state.favorites.length)) save();
        return state;
    }

    return {
        load,
        update(change) {
            state = change(load());
            save();
            return state;
        },
        get hasUnsavedChanges() { return pending; }
    };
}

export const airportStorage = createAirportStorage();
