import { isAirportReference } from "./airport-identity.js";
import { airportStorage } from "./airport-storage.js";

export const loadItinerary = () => airportStorage.load().legs;
export const loadItineraryStart = () => airportStorage.load().start;
export const getItineraryEnd = () => loadItinerary().at(-1)?.destination ?? loadItineraryStart();

function newLeg(origin, destination) {
    // getRandomValues also works on ordinary HTTP development origins.
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
        byte.toString(16).padStart(2, "0")).join("");
    return { id, origin, destination, departureDate: "" };
}

export function saveCurrentAirport(airport, same = (left, right) => left === right) {
    const end = getItineraryEnd();
    const reference = airport?.reference;
    const added = isAirportReference(reference) && !same(end, reference);
    if (added) {
        airportStorage.update(state => end
            ? { ...state, legs: [...state.legs, newLeg(end, reference)] }
            : { ...state, start: reference });
    }
    return {
        added, createdLeg: Boolean(added && end),
        itinerary: loadItinerary(), startAirport: loadItineraryStart()
    };
}

export function saveLeg(origin, destination) {
    const from = origin?.reference;
    const to = destination?.reference;
    if (!isAirportReference(from) || !isAirportReference(to) || from === to) return loadItinerary();
    return airportStorage.update(state => ({
        ...state, start: state.start ?? from, legs: [...state.legs, newLeg(from, to)]
    })).legs;
}

export function updateLegDate(id, departureDate) {
    if (typeof departureDate !== "string" || (departureDate && !/^\d{4}-\d{2}-\d{2}$/.test(departureDate))) {
        return loadItinerary();
    }
    return airportStorage.update(state => ({
        ...state, legs: state.legs.map(leg => leg.id === id ? { ...leg, departureDate } : leg)
    })).legs;
}

export function removeLeg(id) {
    return airportStorage.update(state => ({
        ...state, legs: state.legs.filter(leg => leg.id !== id)
    })).legs;
}

export function clearItinerary() {
    return airportStorage.update(state => ({ ...state, start: null, legs: [] })).legs;
}
