import { isAirportReference, legacyReference } from "./airport-identity.js";
import { airportStorage } from "./airport-storage.js";

const asReference = value => isAirportReference(value?.reference ?? value)
    ? value?.reference ?? value : legacyReference(value);
const matches = (item, value) => item === asReference(value) || item === value?.legacyReference;

export const loadSavedAirports = () => airportStorage.load().favorites;
export const isAirportSaved = value => loadSavedAirports().some(item => matches(item, value));

export function toggleSavedAirport(value) {
    const reference = asReference(value);
    if (!reference) return { saved: false, airports: loadSavedAirports() };
    const saved = !isAirportSaved(value);
    const { favorites: airports } = airportStorage.update(state => ({
        ...state,
        favorites: saved ? [...state.favorites, reference] : state.favorites.filter(item => !matches(item, value))
    }));
    return { saved, airports };
}
