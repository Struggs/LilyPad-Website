const THEME_COLORS = {
    summer: ["#8dd22e", "#54d6ec"],
    spring: ["#7abc55", "#f2a2bd"],
    fall: ["#e77b35", "#f1b44d"],
    winter: ["#5ec4ed", "#a495ef"]
};

let globe;
let altitude = 1.5;
let activeTheme = "summer";
let currentOrigin = null;
let currentDestinations = [];
let savedLegs = [];
let backgroundPoints = [];
let itineraryOnlyMode = false;

export function createGlobe(element, onAirportClick) {
    if (typeof window.Globe !== "function") throw new Error("Globe library did not load.");

    globe = window.Globe()(element)
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg")
        .bumpImageUrl("https://unpkg.com/three-globe/example/img/earth-topology.png")
        .showGraticules(true)
        .showAtmosphere(true)
        .atmosphereColor("#a9efff")
        .atmosphereAltitude(0.16)
        .pointLat("lat").pointLng("lng").pointAltitude(0.012)
        .pointRadius("size").pointColor("color")
        .pointLabel(point => {
            const label = document.createElement("span");
            label.textContent = `${point.code} — ${point.city || point.name}`;
            return label;
        })
        .onPointClick(point => { if (typeof onAirportClick === "function") { onAirportClick(point); }})
        .arcStartLat("startLat").arcStartLng("startLng")
        .arcEndLat("endLat").arcEndLng("endLng")
        .arcColor("color").arcAltitudeAutoScale(0.34).arcStroke(0.6)
        .arcDashLength(0.7).arcDashGap(0.22)
        .arcDashInitialGap(() => Math.random()).arcDashAnimateTime(2400);

    globe.controls().autoRotate = true;
    globe.controls().autoRotateSpeed = 0.24;
    globe.controls().enableDamping = true;
    const controls = globe.controls();

    controls.addEventListener(
        "start",
        stopAutoRotate
    );

    element.addEventListener(
        "pointerdown",
        stopAutoRotate,
        { passive: true }
    );

    element.addEventListener(
        "wheel",
        stopAutoRotate,
        { passive: true }
    );

    element.addEventListener(
        "touchstart",
        stopAutoRotate,
        { passive: true }
    );

    resize(element);
    window.addEventListener("resize", () => resize(element), { passive: true });
    resetView();
    return globe;
}

export function stopAutoRotate() {
    if (!globe) return;
    globe.controls().autoRotate = false;
}

function resize(element) {
    if (!globe) return;
    globe.width(element.clientWidth).height(element.clientHeight);
}

export function renderStartupPoints(airports) {
    if (!globe) return;

    currentOrigin = null;
    currentDestinations = [];

    const startupPoints =
        airports.map(airport => ({
            ...airport,
            size: 0.24,
            color: "#58ad21"
        }));

    const savedPoints =
        savedLegs.flatMap(leg => [
            {
                ...leg.origin,
                size: 0.3,
                color: "#1976d2"
            },
            {
                ...leg.destination,
                size: 0.3,
                color: "#1976d2"
            }
        ]);

    const pointMap = new Map();

    [
        ...startupPoints,
        ...savedPoints
    ].forEach(point => {
        pointMap.set(
            point.id,
            point
        );
    });

    globe.pointsData(
        [...pointMap.values()]
    );

    globe.arcsData(
        savedLegs.map(leg => ({
            startLat:
                leg.origin.lat,

            startLng:
                leg.origin.lng,

            endLat:
                leg.destination.lat,

            endLng:
                leg.destination.lng,

            color: [
                "#1976d2",
                "#64b5f6"
            ],

            arcType: "saved"
        }))
    );

    resetView();
}

export function renderCatalogBackground(airports) {
    backgroundPoints = airports.map(airport => ({ ...airport, size: 0.2, color: "#58ad21" }));
    if (globe) redrawGlobe();
}

function redrawGlobe() {
    if (!globe) return;

    const colors =
        THEME_COLORS[activeTheme] ||
        THEME_COLORS.summer;

    const currentArcs =
    !itineraryOnlyMode &&
    currentOrigin
        ? currentDestinations.map(
            destination => ({
                startLat:
                    currentOrigin.lat,

                startLng:
                    currentOrigin.lng,

                endLat:
                    destination.lat,

                endLng:
                    destination.lng,

                color: colors,

                arcType:
                    "available"
            })
        )
        : [];

    const itineraryArcs =
        savedLegs.map(leg => ({
            startLat:
                leg.origin.lat,

            startLng:
                leg.origin.lng,

            endLat:
                leg.destination.lat,

            endLng:
                leg.destination.lng,

            color: [
                "#1976d2",
                "#64b5f6"
            ],

            arcType: "saved"
        }));

    const points = new Map(backgroundPoints.map(point => [point.id, point]));

    if ( currentOrigin && !itineraryOnlyMode ) {
        points.set(
            currentOrigin.id,
            {
                ...currentOrigin,
                size: 0.48,
                color: "#ffffff"
            }
        );
    }

    if (!itineraryOnlyMode) {
    for (
        const destination
        of currentDestinations
    ) {
        points.set(
            destination.id,
            {
                ...destination,
                size: 0.28,
                color: colors[0]
            }
        );
    }
}


    for (const leg of savedLegs) {
        points.set(
            leg.origin.id,
            {
                ...leg.origin,
                size: 0.3,
                color: "#1976d2"
            }
        );

        points.set(
            leg.destination.id,
            {
                ...leg.destination,
                size: 0.3,
                color: "#1976d2"
            }
        );
    }

    globe.pointsData(
        [...points.values()]
    );

    globe.arcsData([
        ...itineraryArcs,
        ...currentArcs
    ]);
}

export function renderSavedLegs(
    itinerary,
    airportsByCode,
    showOnlyItinerary = false
) {
    itineraryOnlyMode =
        showOnlyItinerary;

    savedLegs = itinerary
        .map(leg => {
            const origin =
                airportsByCode.get(
                    leg.origin
                );

            const destination =
                airportsByCode.get(
                    leg.destination
                );

            if (
                !origin ||
                !destination
            ) {
                return null;
            }

            return {
                origin,
                destination
            };
        })
        .filter(Boolean);

    redrawGlobe();
}

export function renderRoutes(
    origin,
    destinations,
    focus = true
) {
    currentOrigin = origin;
    currentDestinations = destinations;

    redrawGlobe();
    if (focus) focusAirport(origin);
}

export function focusAirport(airport) {
    if (!globe || !airport) return;

    stopAutoRotate();

    altitude = 0.85;

    globe.pointOfView(
        {
            lat: airport.lat,
            lng: airport.lng,
            altitude
        },
        1200
    );
}

export function zoomBy(change) {
    if (!globe) return;
    altitude = Math.min(3, Math.max(0.45, altitude + change));
    const current = globe.pointOfView();
    globe.pointOfView({ ...current, altitude }, 350);
}

export function resetView() {
    if (!globe) return;

    altitude = 1.8;

    globe.pointOfView(
        {
            lat: 36.16,
            lng: -86.78,
            altitude
        },
        900
    );
}

export function applyGlobeTheme(theme) {
    activeTheme = THEME_COLORS[theme] ? theme : "summer";
    if (!globe) return;
    const colors = THEME_COLORS[activeTheme];
    globe.atmosphereColor(colors[1]);
}
