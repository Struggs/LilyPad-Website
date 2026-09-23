/*
    Google Flights multi-city URL builder.

    Google stores flight search information
    inside a Base64-encoded Protocol Buffer
    called "tfs".
*/


const PROTOBUF_VARINT = 0;
const PROTOBUF_LENGTH_DELIMITED = 2;


/*
    Google Flights enum values.
*/

const GOOGLE_SEAT_ECONOMY = 1;
const GOOGLE_TRIP_MULTI_CITY = 3;
const GOOGLE_PASSENGER_ADULT = 1;


/*
    Encode a positive integer using
    Protocol Buffer varint encoding.
*/

function encodeVarint(value) {
    const bytes = [];

    let remaining =
        value >>> 0;

    while (remaining > 0x7f) {
        bytes.push(
            (remaining & 0x7f) | 0x80
        );

        remaining >>>= 7;
    }

    bytes.push(
        remaining & 0x7f
    );

    return bytes;
}


function encodeTag(
    fieldNumber,
    wireType
) {
    return encodeVarint(
        (fieldNumber << 3) |
        wireType
    );
}


function encodeString(
    fieldNumber,
    value
) {
    const encodedValue =
        new TextEncoder().encode(
            value
        );

    return [
        ...encodeTag(
            fieldNumber,
            PROTOBUF_LENGTH_DELIMITED
        ),

        ...encodeVarint(
            encodedValue.length
        ),

        ...encodedValue
    ];
}


function encodeNumber(
    fieldNumber,
    value
) {
    return [
        ...encodeTag(
            fieldNumber,
            PROTOBUF_VARINT
        ),

        ...encodeVarint(
            value
        )
    ];
}


function encodeMessage(
    fieldNumber,
    messageBytes
) {
    return [
        ...encodeTag(
            fieldNumber,
            PROTOBUF_LENGTH_DELIMITED
        ),

        ...encodeVarint(
            messageBytes.length
        ),

        ...messageBytes
    ];
}


/*
    Airport message.

    Airport code is stored as field 2.
*/

function encodeAirport(
    airportCode
) {
    return encodeString(
        2,
        airportCode
    );
}


/*
    One flight leg.

    Date: field 2
    Origin airport: field 13
    Destination airport: field 14
*/

function encodeFlightLeg(
    leg
) {
    const bytes = [];

    bytes.push(
        ...encodeString(
            2,
            leg.departureDate
        )
    );

    bytes.push(
        ...encodeMessage(
            13,
            encodeAirport(
                leg.origin
            )
        )
    );

    bytes.push(
        ...encodeMessage(
            14,
            encodeAirport(
                leg.destination
            )
        )
    );

    return bytes;
}


/*
    Build the complete Google Flights
    search message.

    Flight data: field 3
    Passengers: field 8
    Seat type: field 9
    Trip type: field 19
*/

function encodeGoogleFlightsSearch(
    itineraryGroup
) {
    const bytes = [];

    itineraryGroup.forEach(leg => {
        bytes.push(
            ...encodeMessage(
                3,
                encodeFlightLeg(
                    leg
                )
            )
        );
    });

    /*
        One adult passenger.
    */

    bytes.push(
        ...encodeNumber(
            8,
            GOOGLE_PASSENGER_ADULT
        )
    );

    /*
        Economy seat.
    */

    bytes.push(
        ...encodeNumber(
            9,
            GOOGLE_SEAT_ECONOMY
        )
    );

    /*
        Multi-city search.
    */

    bytes.push(
        ...encodeNumber(
            19,
            GOOGLE_TRIP_MULTI_CITY
        )
    );

    return new Uint8Array(
        bytes
    );
}


function bytesToBase64(
    bytes
) {
    let binary = "";

    bytes.forEach(byte => {
        binary +=
            String.fromCharCode(
                byte
            );
    });

    return btoa(binary);
}


/*
    Creates one Google Flights URL
    for up to five itinerary legs.
*/

export function createGoogleFlightsUrl(
    itineraryGroup
) {
    if (
        !Array.isArray(
            itineraryGroup
        ) ||
        itineraryGroup.length === 0
    ) {
        throw new Error(
            "A flight group is required."
        );
    }

    if (
        itineraryGroup.length > 5
    ) {
        throw new Error(
            "Google Flights groups may contain no more than five legs."
        );
    }

    itineraryGroup.forEach(
        (
            leg,
            index
        ) => {
            const legNumber =
                index + 1;

            if (
                !leg.origin ||
                !leg.destination ||
                !leg.departureDate
            ) {
                throw new Error(
                    `Flight ${legNumber} is missing booking information.`
                );
            }
        }
    );

    const encodedSearch =
        encodeGoogleFlightsSearch(
            itineraryGroup
        );

    const tfs =
        bytesToBase64(
            encodedSearch
        );

    const url =
        new URL(
            "https://www.google.com/travel/flights"
        );

    url.searchParams.set(
        "tfs",
        tfs
    );

    url.searchParams.set(
        "hl",
        "en"
    );

    url.searchParams.set(
        "curr",
        "USD"
    );

    return url.toString();
}


/*
    Divide the itinerary into groups
    containing no more than five flights.
*/

export function groupItineraryForGoogle(
    itinerary,
    maximumGroupSize = 5
) {
    const groups = [];

    for (
        let index = 0;
        index < itinerary.length;
        index += maximumGroupSize
    ) {
        groups.push(
            itinerary.slice(
                index,
                index + maximumGroupSize
            )
        );
    }

    return groups;
}