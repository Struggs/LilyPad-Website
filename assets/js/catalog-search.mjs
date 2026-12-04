const normalize = value => String(value ?? "").trim().toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

export function indexAirportSearch(rows) {
    const exact = new Map();
    const records = rows.map(row => {
        const codes = row.slice(6).map(normalize).filter(Boolean);
        const record = { id: row[0], name: normalize(row[1]), city: normalize(row[2]),
            geography: row.slice(3, 6).map(normalize).join(" "), codes };
        for (const code of new Set(codes)) {
            if (!exact.has(code)) exact.set(code, []);
            exact.get(code).push(record.id);
        }
        return record;
    });
    return query => {
        const term = normalize(query).slice(0, 80);
        if (!term) return [];
        const matches = exact.get(term);
        if (matches) return matches.slice(0, 7);
        const best = [];
        for (const row of records) {
            const rank = row.codes.some(code => code.startsWith(term)) ? 5
                : row.city === term ? 4 : row.city.startsWith(term) ? 3
                    : row.name.includes(term) ? 2 : row.geography.includes(term) ? 1 : 0;
            if (!rank || (best.length === 7 && rank <= best.at(-1).rank)) continue;
            const index = best.findIndex(match => match.rank < rank);
            best.splice(index < 0 ? best.length : index, 0, { id: row.id, rank });
            if (best.length > 7) best.pop();
        }
        return best.map(match => match.id);
    };
}
