import { indexAirportSearch } from "./catalog-search.mjs";

let search;
self.onmessage = ({ data }) => {
    if (data.rows) {
        search = indexAirportSearch(data.rows);
        return;
    }
    self.postMessage({ id: data.id, ids: search(data.query) });
};
