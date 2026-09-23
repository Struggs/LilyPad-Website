const STORAGE_KEY =
    "lily-pad-itinerary";

const START_STORAGE_KEY =
    "lily-pad-itinerary-start";


function isValidCode(value) {
    return (
        typeof value === "string" &&
        /^[A-Z0-9]{3}$/.test(value)
    );
}


function isValidDate(value) {
    if (
        value === null ||
        value === ""
    ) {
        return true;
    }

    return /^\d{4}-\d{2}-\d{2}$/.test(
        value
    );
}


function saveItinerary(itinerary) {
    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(itinerary)
    );
}


function saveItineraryStart(code) {
    if (!isValidCode(code)) {
        return;
    }

    localStorage.setItem(
        START_STORAGE_KEY,
        code
    );
}


export function loadItinerary() {
    try {
        const stored =
            localStorage.getItem(
                STORAGE_KEY
            );

        if (!stored) {
            return [];
        }

        const parsed =
            JSON.parse(stored);

        if (!Array.isArray(parsed)) {
            return [];
        }

        return parsed
            .filter(leg => {
                return (
                    leg &&
                    isValidCode(leg.origin) &&
                    isValidCode(
                        leg.destination
                    )
                );
            })
            .map(leg => {
                return {
                    origin:
                        leg.origin,

                    destination:
                        leg.destination,

                    departureDate:
                        isValidDate(
                            leg.departureDate
                        )
                            ? leg.departureDate || ""
                            : ""
                };
            });
    } catch (error) {
        console.warn(
            "Could not load saved itinerary:",
            error
        );

        return [];
    }
}


export function loadItineraryStart() {
    const stored =
        localStorage.getItem(
            START_STORAGE_KEY
        );

    if (isValidCode(stored)) {
        return stored;
    }

    /*
        Older saved itineraries did not have
        a separate starting-airport value.
    */

    const itinerary =
        loadItinerary();

    if (itinerary.length) {
        const startCode =
            itinerary[0].origin;

        saveItineraryStart(
            startCode
        );

        return startCode;
    }

    return null;
}


export function getItineraryEnd() {
    const itinerary =
        loadItinerary();

    if (itinerary.length) {
        return itinerary[
            itinerary.length - 1
        ].destination;
    }

    return loadItineraryStart();
}


export function saveCurrentAirport(
    airport
) {
    if (
        !airport ||
        !isValidCode(airport.code)
    ) {
        return {
            added: false,
            createdLeg: false,
            itinerary:
                loadItinerary(),
            startAirport:
                loadItineraryStart()
        };
    }

    const itinerary =
        loadItinerary();

    let startAirport =
        loadItineraryStart();

    /*
        The first saved airport establishes
        the trip's starting point.
    */

    if (!startAirport) {
        startAirport =
            airport.code;

        saveItineraryStart(
            startAirport
        );

        return {
            added: true,
            createdLeg: false,
            itinerary,
            startAirport
        };
    }

    const currentEnd =
        itinerary.length
            ? itinerary[
                itinerary.length - 1
            ].destination
            : startAirport;

    /*
        Do not create a flight from an airport
        back to itself.
    */

    if (
        currentEnd ===
        airport.code
    ) {
        return {
            added: false,
            createdLeg: false,
            itinerary,
            startAirport
        };
    }

    itinerary.push({
        origin:
            currentEnd,

        destination:
            airport.code,

        departureDate:
            ""
    });

    saveItinerary(
        itinerary
    );

    return {
        added: true,
        createdLeg: true,
        itinerary,
        startAirport
    };
}


export function saveLeg(
    origin,
    destination
) {
    if (
        !origin ||
        !destination
    ) {
        return loadItinerary();
    }

    if (
        !isValidCode(origin.code) ||
        !isValidCode(destination.code)
    ) {
        return loadItinerary();
    }

    const itinerary =
        loadItinerary();

    if (!loadItineraryStart()) {
        saveItineraryStart(
            origin.code
        );
    }

    const alreadySaved =
        itinerary.some(leg => {
            return (
                leg.origin === origin.code &&
                leg.destination ===
                    destination.code
            );
        });

    if (!alreadySaved) {
        itinerary.push({
            origin:
                origin.code,

            destination:
                destination.code,

            departureDate:
                ""
        });

        saveItinerary(
            itinerary
        );
    }

    return itinerary;
}


export function updateLegDate(
    originCode,
    destinationCode,
    departureDate
) {
    if (
        !isValidCode(originCode) ||
        !isValidCode(destinationCode) ||
        !isValidDate(departureDate)
    ) {
        return loadItinerary();
    }

    const itinerary =
        loadItinerary().map(leg => {
            const isMatchingLeg =
                leg.origin === originCode &&
                leg.destination ===
                    destinationCode;

            if (!isMatchingLeg) {
                return leg;
            }

            return {
                ...leg,
                departureDate
            };
        });

    saveItinerary(
        itinerary
    );

    return itinerary;
}


export function removeLeg(
    originCode,
    destinationCode
) {
    const itinerary =
        loadItinerary().filter(leg => {
            return !(
                leg.origin === originCode &&
                leg.destination ===
                    destinationCode
            );
        });

    saveItinerary(
        itinerary
    );

    return itinerary;
}


export function clearItinerary() {
    localStorage.removeItem(
        STORAGE_KEY
    );

    localStorage.removeItem(
        START_STORAGE_KEY
    );

    return [];
}