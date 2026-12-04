export async function loadRoutes(url) {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Route data returned HTTP ${response.status}.`);
    const data = await response.json();
    return new Map(Object.entries(data));
}

export function resolveSampleRoutes(routes, airportsByCode) {
    return new Map([...routes].flatMap(([code, destinations]) => {
        const origin = airportsByCode.get(code);
        return origin ? [[origin.id, destinations.map(code => airportsByCode.get(code)).filter(Boolean)]] : [];
    }));
}

export function destinationsFor(origin, routes) {
    return routes.get(origin.id) ?? [];
}
