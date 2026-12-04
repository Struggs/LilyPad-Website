import {
    loadAirports
} from "./airports.js";

import {
    findAirports
} from "./search.js";

import {
    loadRoutes,
    resolveSampleRoutes,
    destinationsFor
} from "./routes.js";
import { airportStorage } from "./airport-storage.js";

import {
    createGlobe,
    renderRoutes,
    renderStartupPoints,
    renderCatalogBackground,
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

    resolver: null,
    catalog: null,
    clusterPicker: null,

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

let searchSequence = 0;
let selectionSequence = 0;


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

    return state.resolver.same(firstLeg.origin, finalLeg.destination);
}

function endpointLabel(reference) {
    return state.resolver?.get(reference)?.code ?? reference.replace(/^legacy:/, "");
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

function openItineraryDrawer() {
    setItineraryDrawerOpen(true);
}

function closeItineraryDrawer() {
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
        state.resolver.same(itineraryEnd, airport.reference);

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
            state.selected,
            state.resolver.same
        );

    state.itinerary =
        result.itinerary;

    state.itineraryStart =
        result.startAirport;

    updateItinerary();
    updateCurrentStopButtons();

    openItineraryDrawer();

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
        `${endpointLabel(addedLeg.origin)} to ${endpointLabel(addedLeg.destination)} added to your itinerary.`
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
    state.resolver,
    handleRemoveLeg,
    handleBookLeg,
    handleLegDateChange,
    handleBookAllFlights,
    state.itineraryStart
);

    if (airportStorage.hasUnsavedChanges) {
        const warning = document.createElement("p");
        warning.setAttribute("role", "status");
        warning.textContent = "Browser storage is unavailable. Changes may be lost when you reload.";
        elements.itineraryList.append(warning);
    }

    const closedTrip =
        itineraryReturnsToOrigin();

    renderSavedLegs(
        state.itinerary,
        state.resolver,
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
    state.catalog?.remember(origin);
    state.catalog?.remember(destination);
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

    openItineraryDrawer();

    setStatus(
        elements.status,
        `${origin.code} to ${destination.code} saved to your itinerary.`
    );
}

function handleRemoveLeg(legId) {
    state.itinerary =
        removeLeg(legId);

    state.itineraryStart =
    loadItineraryStart();

    updateCurrentStopButtons();
    updateItinerary();

    setStatus(
        elements.status,
        "Flight removed from your itinerary."
    );
}

function handleLegDateChange(
    legIndex,
    legId,
    departureDate
) {
    const changedLeg = state.itinerary[legIndex];
    const originCode = endpointLabel(changedLeg.origin);
    const destinationCode = endpointLabel(changedLeg.destination);
    state.itinerary =
        updateLegDate(
            legId,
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
                    leg.id,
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
            !state.resolver.same(previousLeg.destination, currentLeg.origin)
        ) {
            setStatus(
                elements.status,
                `Flight ${index + 1} starts at ${endpointLabel(currentLeg.origin)}, but flight ${index} ends at ${endpointLabel(previousLeg.destination)}.`
            );

            return;
        }
    }

    const bookingLegs = state.itinerary.map(leg => ({
        ...leg,
        origin: bookingCode(state.resolver.get(leg.origin)),
        destination: bookingCode(state.resolver.get(leg.destination))
    }));
    const incompatible = bookingLegs.findIndex(leg => !leg.origin || !leg.destination);
    if (incompatible !== -1) {
        setStatus(elements.status, `Flight ${incompatible + 1} has an airport that cannot be used with Google Flights.`);
        return;
    }
    const flightGroups = groupItineraryForGoogle(bookingLegs);

    let googleFlightsUrls;

    try {
        googleFlightsUrls =
            flightGroups.map(group => {
                return createGoogleFlightsUrl(
                    group
                );
            });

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

function bookingCode(airport) {
    return airport && airport.active !== false && airport.operationalStatus !== "closed"
        && airport.type !== "closed" && /^[A-Z]{3}$/.test(airport.code) ? airport.code : null;
}

function handleBookLeg(origin, destination) {
    const from = bookingCode(origin);
    const to = bookingCode(destination);
    if (!from || !to) {
        setStatus(elements.status, "This flight has an airport that cannot be used with Google Flights.");
        return;
    }
    const query =
        `${from} to ${to} flights`;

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
    const displayCode = airport.code || airport.icao || airport.sourceIdent;

    if (
        addToHistory &&
        state.selected &&
        state.selected.id !== airport.id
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
            state.routes
        );

    elements.searchInput.value =
        `${airport.city || airport.name}${displayCode ? ` (${displayCode})` : ""}`;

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
        `Sample Connections From ${displayCode || airport.name}`;

    elements.routePanelDescription.textContent =
        airport.active === false || airport.operationalStatus === "closed"
            ? "Historical facility. Commercial flight search is unavailable."
            : `Continue exploring from ${airport.city || airport.name}.`;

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

function renderResults(results) {
    elements.searchInput.setAttribute("aria-expanded", results.length ? "true" : "false");
    renderSearchResults(elements.searchResults, results, chooseAirport);
    return results;
}

function chooseAirport(airport) {
    if (!state.catalog) return selectAirport(airport);
    const request = ++selectionSequence;
    state.catalog.select(airport).then(detail => {
        if (request !== selectionSequence || !detail) return;
        state.catalog.remember(detail);
        selectAirport(detail);
        return state.catalog.destinations(detail).then(destinations => {
            if (request !== selectionSequence || state.selected?.id !== detail.id) return;
            for (const airport of destinations) state.catalog.remember(airport);
            state.routes.set(detail.id, destinations);
            renderRouteCards(elements.routeCards, detail, destinations, chooseAirport, handleSaveLeg);
            renderRoutes(detail, destinations, false);
            setStatus(elements.status, `${detail.name} selected. ${destinations.length} sample routes shown.`);
        }).catch(() => {
            if (request === selectionSequence && state.selected?.id === detail.id) {
                setStatus(elements.status, "Airport selected. The sample routes could not load.");
            }
        });
    }).catch(() => {
        if (request === selectionSequence) setStatus(elements.status, "Airport details could not load.");
    });
}

function search(selectFirst = false) {
    if (state.catalog) {
        const query = elements.searchInput.value;
        const request = ++searchSequence;
        if (!query.trim()) return renderResults([]);
        const started = performance.now();
        state.catalog.search(query).then(results => {
            if (request !== searchSequence || elements.searchInput.value !== query) return;
            renderResults(results);
            if (performance.getEntriesByName("lily-pad:catalog-search").length >= 120) {
                performance.clearMeasures("lily-pad:catalog-search");
            }
            performance.measure("lily-pad:catalog-search", { start: started });
            if (selectFirst && results.length) chooseAirport(results[0]);
        }).catch(() => {
            if (request !== searchSequence) return;
            renderResults([]);
            setStatus(elements.status, "Catalog search could not load. Globe exploration is still available.");
        });
        return [];
    }
    const results =
        findAirports(
            state.airports,
            elements.searchInput.value
        );

    renderResults(results);
    if (selectFirst && results.length) chooseAirport(results[0]);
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
                ++searchSequence;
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

                search(true);
            }

            if (event.key === "Escape") {
                ++searchSequence;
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
            search(true);
        }
    );

    elements.itineraryToggle.addEventListener(
        "click",
        toggleItineraryDrawer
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
        const query = new URLSearchParams(window.location.search);
        const useHostedCatalog = import.meta.env.LILYPAD_HOSTED_PREVIEW === true && query.get("catalog") !== "legacy";
        const useLocalCatalog = import.meta.env.LILYPAD_HOSTED_PREVIEW !== true && import.meta.env.DEV
            && ["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname)
            && query.get("local-catalog") === "1";
        const useCatalog = useHostedCatalog || useLocalCatalog;
        let catalogLoadFailed = false;
        const globe = createGlobe(
            elements.globe,
            airportPoint => {
                if (state.clusterPicker) {
                    state.clusterPicker.select(airportPoint);
                    return;
                }
                const fullAirport =
                    state.resolver?.byIdentity(airportPoint);

                if (fullAirport) {
                    chooseAirport(
                        fullAirport
                    );
                }
            },
            useCatalog
        );

        applyGlobeTheme(
            document.body.dataset.theme
        );

        bindEvents();

        if (useCatalog) {
            try {
                const [{ openLocalCatalog, openHostedCatalog }, { createGlobeCamera }, { startAirportLod }, { createAirportClusterPicker }] = await Promise.all([
                    import("./local-catalog.mjs"), import("./globe-camera.mjs"), import("./airport-lod.mjs"),
                    import("./airport-cluster-picker.mjs")
                ]);
                const catalog = await (useHostedCatalog ? openHostedCatalog() : openLocalCatalog());
                const camera = createGlobeCamera(globe, elements.globe);
                const picker = createAirportClusterPicker(catalog, camera, chooseAirport,
                    elements.globe.parentElement.querySelector(".globe-controls"), []);
                const mode = document.getElementById("airport-visibility");
                mode.value = "popular";
                const lod = startAirportLod(camera, catalog.mapPoints(), (points, level) => {
                    renderCatalogBackground(points);
                    picker.update(points);
                    elements.globe.setAttribute("aria-label", `Interactive airport globe, detail level ${level}, ${points.length} background markers`);
                }, mode.value);
                picker.setAirports(lod.visibleAirports());
                const changeVisibility = () => {
                    const eligible = lod.setMode(mode.value);
                    if (eligible) picker.setAirports(eligible);
                };
                mode.addEventListener("change", changeVisibility);
                mode.parentElement.hidden = false;
                if (import.meta.hot) import.meta.hot.dispose(() => {
                    mode.removeEventListener("change", changeVisibility);
                    lod.dispose();
                    picker.dispose();
                    catalog.dispose();
                });
                state.clusterPicker = picker;
                state.catalog = state.resolver = catalog;
                elements.searchInput.value = "";
                elements.routeCards.textContent = "Choose an airport to see its sample connections.";
                setStatus(elements.status, `${catalog.count.toLocaleString()} airports loaded. Search or select a marker.`);
                updateItinerary();
                const savedReferences = new Set([state.itineraryStart,
                    ...state.itinerary.flatMap(leg => [leg.origin, leg.destination])]);
                Promise.allSettled([...savedReferences].map(reference => catalog.hydrate(reference)))
                    .then(updateItinerary);
                return;
            } catch {
                catalogLoadFailed = true;
                setStatus(elements.status, "Airport catalog unavailable. Loading the legacy explorer.");
            }
        }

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

        state.resolver = airportData.resolver;
        state.routes = resolveSampleRoutes(routes, state.airportsByCode);

        updateItinerary();

        showStartupAirports();
        if (catalogLoadFailed) setStatus(elements.status, "Airport catalog unavailable. Using the legacy explorer.");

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
