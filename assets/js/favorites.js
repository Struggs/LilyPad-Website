const STORAGE_KEY =
    "lily-pad-saved-airports";

function isValidCode(value) {
    return (
        typeof value === "string" &&
        /^[A-Z0-9]{3}$/.test(value)
    );
}

export function loadSavedAirports() {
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

        return [
            ...new Set(
                parsed.filter(isValidCode)
            )
        ];
    } catch (error) {
        console.warn(
            "Could not load saved airports:",
            error
        );

        return [];
    }
}

export function isAirportSaved(
    airportCode
) {
    return loadSavedAirports()
        .includes(airportCode);
}

export function toggleSavedAirport(
    airportCode
) {
    if (!isValidCode(airportCode)) {
        return {
            saved: false,
            airports: loadSavedAirports()
        };
    }

    const savedAirports =
        loadSavedAirports();

    const alreadySaved =
        savedAirports.includes(
            airportCode
        );

    const updatedAirports =
        alreadySaved
            ? savedAirports.filter(
                code =>
                    code !== airportCode
            )
            : [
                ...savedAirports,
                airportCode
            ];

    localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(updatedAirports)
    );

    return {
        saved: !alreadySaved,
        airports: updatedAirports
    };
}