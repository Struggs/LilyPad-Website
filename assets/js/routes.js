export async function loadRoutes(url) {
    const response = await fetch(url, { credentials: "same-origin" });
    if (!response.ok) throw new Error(`Route data returned HTTP ${response.status}.`);
    const data = await response.json();
    return new Map(Object.entries(data));
}

export function destinationsFor(origin, routes, airportsByCode) {
    const codes = routes.get(origin.code) || [];
    return codes.map(code => airportsByCode.get(code)).filter(Boolean);
}
