function normalize(value) {
    return value.trim().toLocaleLowerCase();
}

export function findAirports(airports, input, limit = 7) {
    const query = normalize(input).slice(0, 80);
    if (!query) return [];

    return airports
        .map(airport => {
            const code = normalize(airport.code);
            const city = normalize(airport.city);
            const name = normalize(airport.name);
            const country = normalize(airport.country);
            let relevance = 0;

            if (code === query) relevance += 10_000_000;
            else if (code.startsWith(query)) relevance += 5_000_000;
            if (city === query) relevance += 3_000_000;
            else if (city.startsWith(query)) relevance += 1_500_000;
            if (name.includes(query)) relevance += 700_000;
            if (country.includes(query)) relevance += 100_000;

            return { airport, relevance: relevance + airport.score };
        })
        .filter(result => result.relevance > result.airport.score)
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, limit)
        .map(result => result.airport);
}
