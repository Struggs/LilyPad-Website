import {
    loadAirports
} from "./airports.js";

import {
    findAirports
} from "./search.js";

import {
    loadRoutes,
    destinationsFor
} from "./routes.js";

import {
    createGlobe,
    renderRoutes,
    renderStartupPoints,
    renderSavedLegs,
    focusAirport,
    zoomBy,
    resetView,
    applyGlobeTheme
} from "./globe.js";

import {
    clearElement,
    renderSearchResults,
    renderStartupAirportCards,
    renderRouteCards,
    renderItinerary,
    updateAirportBadge,
    setStatus
} from "./ui.js";

import {
    loadItinerary,
    loadItineraryStart,
    getItineraryEnd,
    saveCurrentAirport,
    saveLeg,
    updateLegDate,
    removeLeg,
    clearItinerary
} from "./itinerary.js";

import {
    createGoogleFlightsUrl,
    groupItineraryForGoogle
} from "./google-flights.js";


// ========================================
// FEATURED STARTING AIRPORTS
// ========================================

const STARTUP_AIRPORT_CODES = [
    "ATL",
    "DFW",
    "ORD",
    "DEN",
    "LAX",
    "JFK",
    "MIA",
    "SEA",
    "LAS",
    "BNA"
];


// ========================================
// HTML ELEMENTS
// ========================================

const elements = {

    saveCurrentAirport:
    document.getElementById(
        "save-current-airport-button"
    ),

    saveCurrentStop:
    document.getElementById(
        "save-current-stop-button"
    ),

    searchInput:
        document.getElementById(
            "airport-search"
        ),

    searchButton:
        document.getElementById(
            "search-button"
        ),

    searchResults:
        document.getElementById(
            "search-results"
        ),

    routeCards:
        document.getElementById(
            "route-cards"
        ),

    selectedName:
        document.getElementById(
            "selected-airport-name"
        ),

    selectedCode:
        document.getElementById(
            "selected-airport-code"
        ),


    status:
        document.getElementById(
            "status-message"
        ),

    globe:
        document.getElementById(
            "globe"
        ),

    focus:
        document.getElementById(
            "focus-button"
        ),

    zoomIn:
        document.getElementById(
            "zoom-in-button"
        ),

    zoomOut:
        document.getElementById(
            "zoom-out-button"
        ),

    reset:
        document.getElementById(
            "reset-button"
        ),

    back:
        document.getElementById(
            "back-button"
        ),

    routePanelTitle:
        document.getElementById(
            "route-panel-title"
        ),

    routePanelDescription:
        document.getElementById(
            "route-panel-description"
        ),

    itineraryDrawer:
        document.getElementById(
            "itinerary-drawer"
        ),

    itineraryToggle:
        document.getElementById(
            "itinerary-toggle"
        ),

    itineraryList:
        document.getElementById(
            "itinerary-list"
        ),

    itineraryCount:
        document.getElementById(
            "itinerary-count"
        ),

    itineraryChevron:
        document.getElementById(
            "itinerary-chevron"
        ),

    clearItinerary:
        document.getElementById(
            "clear-itinerary-button"
        )
        
};


// ========================================
// APPLICATION STATE
// ========================================

const state = {
    airports: [],

    airportsByCode:
        new Map(),

    routes:
        new Map(),

    selected:
        null,

    startupAirports:
        [],

    navigationHistory:
        [],

    itinerary:
        loadItinerary(),

    itineraryStart:
        loadItineraryStart()
};


// ========================================
// ITINERARY DRAWER STATE
// ========================================

let itineraryCloseTimer = null;


// ========================================
// HELPERS
// ========================================


function itineraryReturnsToOrigin() {
    if (state.itinerary.length < 2) {
        return false;
    }

    const firstLeg =
        state.itinerary[0];

    const finalLeg =
        state.itinerary[
            state.itinerary.length - 1
        ];

    return (
        firstLeg.origin ===
        finalLeg.destination
    );
}


// ========================================
// ITINERARY DRAWER
// ========================================

function setItineraryDrawerOpen(
    isOpen
) {
    elements.itineraryDrawer.classList.toggle(
        "is-open",
        isOpen
    );

    elements.itineraryToggle.setAttribute(
        "aria-expanded",
        String(isOpen)
    );

    elements.itineraryChevron.textContent =
        isOpen
            ? "‹"
            : "›";
}

function openItineraryDrawer(
    autoClose = false
) {
    window.clearTimeout(
        itineraryCloseTimer
    );

    setItineraryDrawerOpen(true);

    if (autoClose) {
        itineraryCloseTimer =
            window.setTimeout(
                () => {
                    setItineraryDrawerOpen(
                        false
                    );
                },
                3200
            );
    }
}

function closeItineraryDrawer() {
    window.clearTimeout(
        itineraryCloseTimer
    );

    setItineraryDrawerOpen(false);
}

function toggleItineraryDrawer() {
    const isOpen =
        elements.itineraryDrawer.classList.contains(
            "is-open"
        );

    setItineraryDrawerOpen(
        !isOpen
    );
}

// ========================================
// ITINERARY
// ========================================

function updateCurrentStopButtons() {
    const airport =
        state.selected;

    const buttons = [
        elements.saveCurrentAirport,
        elements.saveCurrentStop
    ];

    if (!airport) {
        for (const button of buttons) {
            button.disabled = true;
        }

        elements.saveCurrentAirport
            .querySelector("span")
            .textContent = "＋";

        elements.saveCurrentStop.innerHTML =
            '<span aria-hidden="true">＋</span> Save current stop';

        return;
    }

    const itineraryEnd =
        getItineraryEnd();

    const alreadyCurrentStop =
        itineraryEnd === airport.code;

    elements.saveCurrentAirport.disabled =
        alreadyCurrentStop;

    elements.saveCurrentStop.disabled =
        alreadyCurrentStop;

    elements.saveCurrentAirport
        .querySelector("span")
        .textContent =
            alreadyCurrentStop
                ? "✓"
                : "＋";

    elements.saveCurrentAirport.title =
        alreadyCurrentStop
            ? "Current airport is already saved"
            : "Add current airport to itinerary";

    elements.saveCurrentAirport.setAttribute(
        "aria-label",
        elements.saveCurrentAirport.title
    );

    elements.saveCurrentStop.innerHTML =
        alreadyCurrentStop
            ? '<span aria-hidden="true">✓</span> Current stop saved'
            : '<span aria-hidden="true">＋</span> Save current stop';
}


function handleSaveCurrentAirport() {
    if (!state.selected) {
        return;
    }

    const result =
        saveCurrentAirport(
            state.selected
        );

    state.itinerary =
        result.itinerary;

    state.itineraryStart =
        result.startAirport;

    updateItinerary();
    updateCurrentStopButtons();

    openItineraryDrawer(false);

    if (!result.added) {
        setStatus(
            elements.status,
            `${state.selected.name} is already the current itinerary stop.`
        );

        return;
    }

    if (!result.createdLeg) {
        setStatus(
            elements.status,
            `${state.selected.name} saved as the starting point of your itinerary.`
        );

        return;
    }

    const addedLeg =
        state.itinerary[
            state.itinerary.length - 1
        ];

    setStatus(
        elements.status,
        `${addedLeg.origin} to ${addedLeg.destination} added to your itinerary.`
    );
}

function updateItineraryCount() {
    elements.itineraryCount.textContent =
        String(
            state.itinerary.length
        );
}

function updateItinerary() {
    
    renderItinerary(
    elements.itineraryList,
    state.itinerary,
    state.airportsByCode,
    handleRemoveLeg,
    handleBookLeg,
    handleLegDateChange,
    handleBookAllFlights,
    state.itineraryStart
);

    const closedTrip =
        itineraryReturnsToOrigin();

    renderSavedLegs(
        state.itinerary,
        state.airportsByCode,
        closedTrip
    );

    updateItineraryCount();

    elements.itineraryDrawer.classList.toggle(
        "trip-complete",
        closedTrip
    );

    /*
    Keep the drawer open while flights
    are saved in the itinerary.
    */

    if (closedTrip) {
        setStatus(
            elements.status,
            "Your itinerary returns to its starting airport. Showing saved itinerary routes only."
        );
    }
}

function handleSaveLeg(
    origin,
    destination
) {
    state.itinerary =
        saveLeg(
            origin,
            destination
        );
    
    state.itineraryStart =
    loadItineraryStart();

    updateItinerary();

    /*
        Open the drawer briefly whenever
        a new route is saved.
    */

    openItineraryDrawer(false);

    setStatus(
        elements.status,
        `${origin.code} to ${destination.code} saved to your itinerary.`
    );
}

function handleRemoveLeg(
    originCode,
    destinationCode
) {
    state.itinerary =
        removeLeg(
            originCode,
            destinationCode
        );

    state.itineraryStart =
    loadItineraryStart();

    updateCurrentStopButtons();
    updateItinerary();

    setStatus(
        elements.status,
        `${originCode} to ${destinationCode} removed from your itinerary.`
    );
}

function handleLegDateChange(
    legIndex,
    originCode,
    destinationCode,
    departureDate
) {
    state.itinerary =
        updateLegDate(
            originCode,
            destinationCode,
            departureDate
        );

    let clearedDates = 0;

    /*
        If an earlier flight is moved later,
        clear any following dates that now
        occur before it.
    */

    let previousDate =
        departureDate || "";

    for (
        let index = legIndex + 1;
        index < state.itinerary.length;
        index += 1
    ) {
        const leg =
            state.itinerary[index];

        const currentDate =
            leg.departureDate || "";

        /*
            A blank date does not stop validation.
            The next saved date will still be
            compared with the latest date above it.
        */

        if (!currentDate) {
            continue;
        }

        if (
            previousDate &&
            currentDate < previousDate
        ) {
            state.itinerary =
                updateLegDate(
                    leg.origin,
                    leg.destination,
                    ""
                );

            clearedDates += 1;

            continue;
        }

        previousDate =
            currentDate;
    }

    updateItinerary();

    if (clearedDates > 0) {
        const dateWord =
            clearedDates === 1
                ? "date was"
                : "dates were";

        setStatus(
            elements.status,
            `Date saved for ${originCode} to ${destinationCode}. ${clearedDates} later flight ${dateWord} cleared because it occurred before this flight.`
        );

        return;
    }

    if (departureDate) {
        setStatus(
            elements.status,
            `Departure date saved for ${originCode} to ${destinationCode}.`
        );

        return;
    }

    setStatus(
        elements.status,
        `Departure date removed from ${originCode} to ${destinationCode}.`
    );
}

function handleBookAllFlights() {
    if (!state.itinerary.length) {
        setStatus(
            elements.status,
            "Add at least one flight before using Book All."
        );

        return;
    }

    const missingDateIndex =
        state.itinerary.findIndex(
            leg => !leg.departureDate
        );

    if (missingDateIndex !== -1) {
        setStatus(
            elements.status,
            `Flight ${missingDateIndex + 1} still needs a departure date.`
        );

        return;
    }

    for (
        let index = 1;
        index < state.itinerary.length;
        index += 1
    ) {
        const previousLeg =
            state.itinerary[index - 1];

        const currentLeg =
            state.itinerary[index];

        if (
            previousLeg.destination !==
            currentLeg.origin
        ) {
            setStatus(
                elements.status,
                `Flight ${index + 1} starts at ${currentLeg.origin}, but flight ${index} ends at ${previousLeg.destination}.`
            );

            return;
        }
    }

    const flightGroups =
        groupItineraryForGoogle(
            state.itinerary
        );

    console.log(
        "Flight Groups:",
        flightGroups
    );

    let googleFlightsUrls;

    try {
        googleFlightsUrls =
            flightGroups.map(group => {
                return createGoogleFlightsUrl(
                    group
                );
            });

        console.log(
            "Google URLs:",
            googleFlightsUrls
        );

        console.log(
            "URL Count:",
            googleFlightsUrls.length
        );
    } catch (error) {
        console.error(
            "Could not create Google Flights URLs:",
            error
        );

        setStatus(
            elements.status,
            "Lily Pad could not prepare this itinerary for Google Flights."
        );

        return;
    }

    if (
        googleFlightsUrls.length > 1
    ) {
        const approved =
            window.confirm(
                `${state.itinerary.length} flights require ${googleFlightsUrls.length} Google Flights searches.\n\nLily Pad will open ${googleFlightsUrls.length} new tabs. Continue?`
            );

        if (!approved) {
            setStatus(
                elements.status,
                "Google Flights booking was canceled."
            );

            return;
        }
    }

    let openedTabCount = 0;

    googleFlightsUrls.forEach(
        googleFlightsUrl => {
            const bookingWindow =
                window.open(
                    googleFlightsUrl,
                    "_blank"
                );

            if (bookingWindow) {
                bookingWindow.opener =
                    null;

                openedTabCount += 1;
            }
        }
    );

    if (
        openedTabCount <
        googleFlightsUrls.length
    ) {
        setStatus(
            elements.status,
            `Your browser opened ${openedTabCount} of ${googleFlightsUrls.length} Google Flights tabs. Allow popups for Lily Pad, then press Book All again.`
        );

        return;
    }

    const searchWord =
        googleFlightsUrls.length === 1
            ? "search"
            : "searches";

    setStatus(
        elements.status,
        `${state.itinerary.length} flights opened in ${googleFlightsUrls.length} Google Flights ${searchWord}.`
    );
}

function handleBookLeg(
    origin,
    destination
) {
    const query =
        `${origin.code} to ${destination.code} flights`;

    const bookingUrl =
        `https://www.google.com/travel/flights?q=${encodeURIComponent(query)}`;

    window.open(
        bookingUrl,
        "_blank",
        "noopener,noreferrer"
    );
}


// ========================================
// STARTUP AIRPORTS
// ========================================

function showStartupAirports() {
    state.selected = null;

    updateCurrentStopButtons();

    state.navigationHistory = [];

    updateBackButton();

    state.startupAirports =
        STARTUP_AIRPORT_CODES
            .map(code =>
                state.airportsByCode.get(
                    code
                )
            )
            .filter(Boolean);

    renderStartupAirportCards(
        elements.routeCards,
        state.startupAirports,
        airport =>
            selectAirport(airport)
    );

    renderStartupPoints(
        state.startupAirports
    );

    elements.selectedName.textContent =
        "Explore the world";

    elements.selectedCode.textContent =
        "Choose one of the featured airports or search above";

    elements.routePanelTitle.textContent =
        "Start From Here";

    elements.routePanelDescription.textContent =
        "Explore one of the world's most popular airports.";

    setStatus(
        elements.status,
        `${state.airports.length.toLocaleString()} airports loaded. Choose a starting airport.`
    );
}


// ========================================
// NAVIGATION HISTORY
// ========================================

function updateBackButton() {
    elements.back.disabled =
        state.navigationHistory.length === 0;
}

function goBack() {
    const previousAirport =
        state.navigationHistory.pop();

    if (!previousAirport) {
        return;
    }

    selectAirport(
        previousAirport,
        false,
        false
    );

    updateBackButton();
}


// ========================================
// AIRPORT SELECTION
// ========================================

function selectAirport(
    airport,
    scroll = true,
    addToHistory = true
) {
    if (!airport) {
        return;
    }

    if (
        addToHistory &&
        state.selected &&
        state.selected.code !== airport.code
    ) {
        state.navigationHistory.push(
            state.selected
        );

        if (
            state.navigationHistory.length > 20
        ) {
            state.navigationHistory.shift();
        }
    }

    state.selected = airport;

    updateCurrentStopButtons();
    updateBackButton();

    const destinations =
        destinationsFor(
            airport,
            state.routes,
            state.airportsByCode
        );

    elements.searchInput.value =
        `${airport.city || airport.name} (${airport.code})`;

    elements.searchInput.setAttribute(
        "aria-expanded",
        "false"
    );

    clearElement(
        elements.searchResults
    );

    updateAirportBadge(
        elements.selectedName,
        elements.selectedCode,
        airport
    );

    elements.routePanelTitle.textContent =
        `Direct Flights From ${airport.code}`;

    elements.routePanelDescription.textContent =
        `Continue exploring from ${airport.city || airport.name}.`;

    renderRouteCards(
        elements.routeCards,
        airport,
        destinations,

        destination =>
            selectAirport(destination),

        handleSaveLeg
    );

    renderRoutes(
        airport,
        destinations
    );

    setStatus(
        elements.status,
        `${airport.name} selected. ${destinations.length} sample routes shown.`
    );

    if (scroll) {
        document
            .getElementById("explore")
            .scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
    }
}


// ========================================
// SEARCH
// ========================================

function search() {
    const results =
        findAirports(
            state.airports,
            elements.searchInput.value
        );

    elements.searchInput.setAttribute(
        "aria-expanded",
        results.length
            ? "true"
            : "false"
    );

    renderSearchResults(
        elements.searchResults,
        results,
        airport =>
            selectAirport(airport)
    );

    return results;
}


// ========================================
// EVENT LISTENERS
// ========================================

function bindEvents() {

    elements.saveCurrentAirport.addEventListener(
    "click",
    handleSaveCurrentAirport
);

    elements.saveCurrentStop.addEventListener(
    "click",
    handleSaveCurrentAirport
);

    

    elements.searchInput.addEventListener(
        "input",
        () => {
            if (
                !elements.searchInput.value.trim()
            ) {
                clearElement(
                    elements.searchResults
                );

                elements.searchInput.setAttribute(
                    "aria-expanded",
                    "false"
                );

                return;
            }

            search();
        }
        
    );

    elements.searchInput.addEventListener(
        "keydown",
        event => {
            if (event.key === "Enter") {
                event.preventDefault();

                const [first] =
                    search();

                if (first) {
                    selectAirport(first);
                }
            }

            if (event.key === "Escape") {
                clearElement(
                    elements.searchResults
                );

                elements.searchInput.setAttribute(
                    "aria-expanded",
                    "false"
                );
            }
        }
    );

    elements.searchButton.addEventListener(
        "click",
        () => {
            const [first] =
                search();

            if (first) {
                selectAirport(first);
            }
        }
    );

    elements.itineraryToggle.addEventListener(
        "click",
        toggleItineraryDrawer
    );

    /*
        Hovering the drawer opens it.
        Moving the pointer away closes it.
    */

    elements.itineraryDrawer.addEventListener(
    "mouseenter",
    () => {
        window.clearTimeout(
            itineraryCloseTimer
        );

        openItineraryDrawer(false);
    }
);


    elements.itineraryDrawer.addEventListener(
        "mouseleave",
        closeItineraryDrawer
    );

    elements.back.addEventListener(
        "click",
        goBack
    );

    elements.focus.addEventListener(
        "click",
        () => {
            focusAirport(
                state.selected
            );
        }
    );

    elements.zoomIn.addEventListener(
        "click",
        () => {
            zoomBy(-0.2);
        }
    );

    elements.zoomOut.addEventListener(
        "click",
        () => {
            zoomBy(0.2);
        }
    );

    elements.reset.addEventListener(
        "click",
        () => {
            resetView();
        }
    );

    elements.clearItinerary.addEventListener(
        "click",
        () => {
            state.itinerary =
                clearItinerary();
            
            state.itineraryStart =
                null;

            updateCurrentStopButtons();

            updateItinerary();

            closeItineraryDrawer();

            setStatus(
                elements.status,
                "Saved itinerary cleared."
            );
        }
    );
}


// ========================================
// START APPLICATION
// ========================================

async function start() {
    try {
        createGlobe(
            elements.globe,
            airportPoint => {
                const fullAirport =
                    state.airportsByCode.get(
                        airportPoint.code
                    );

                if (fullAirport) {
                    selectAirport(
                        fullAirport
                    );
                }
            }
        );

        applyGlobeTheme(
            document.body.dataset.theme
        );

        bindEvents();

        const [
            airportData,
            routes
        ] = await Promise.all([
            loadAirports(
                "/data/world-airports.csv"
            ),

            loadRoutes(
                "/data/routes.json"
            )
        ]);

        state.airports =
            airportData.list;

        state.airportsByCode =
            airportData.byCode;

        state.routes =
            routes;

        updateItinerary();

        showStartupAirports();

        elements.searchInput.value =
            "";
    } catch (error) {
        console.error(
            "Lily Pad startup error:",
            error
        );

        setStatus(
            elements.status,
            `Startup error: ${error.message}`,
            "error"
        );
    }
}

start();

if (new URLSearchParams(window.location.search).get("supabase-check") === "1") {
    void import("./supabaseClient.js")
        .then(({ checkSupabaseConnection }) => checkSupabaseConnection())
        .then(() => console.info("Supabase check passed (HTTP 200)."))
        .catch(() => console.warn("Supabase check failed. See Network for details."));
}
