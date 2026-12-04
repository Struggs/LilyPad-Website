// Run with node --experimental-vm-modules scripts/test-airport-identity.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SourceTextModule, createContext } from "node:vm";

function storage(entries = {}) {
    const values = new Map(Object.entries(entries));
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value)
    };
}

async function session(localStorage) {
    const context = createContext({ window: { localStorage }, crypto });
    const modules = new Map();
    function module(path) {
        if (!modules.has(path.href)) {
            modules.set(path.href, new SourceTextModule(readFileSync(path, "utf8"), {
                context, identifier: path.href
            }));
        }
        return modules.get(path.href);
    }
    async function load(name) {
        const entry = module(new URL(`../assets/js/${name}.js`, import.meta.url));
        if (entry.status === "unlinked") {
            await entry.link((specifier, from) => module(new URL(specifier, from.identifier)));
        }
        if (entry.status === "linked") await entry.evaluate();
        return entry.namespace;
    }
    return {
        identity: await load("airport-identity"),
        adapter: await load("airport-storage"),
        itinerary: await load("itinerary"),
        favorites: await load("favorites")
    };
}

const original = JSON.stringify([
    { origin: "AAA", destination: "BBB", departureDate: "2030-04-01" },
    { origin: "AAA", destination: "BBB", departureDate: "2030-04-02" },
    { origin: "AAA", destination: "ZZZ", departureDate: "" }
]);
const browser = storage({
    "lily-pad-itinerary": original,
    "lily-pad-itinerary-start": "AAA",
    "lily-pad-saved-airports": '["AAA","AAA","ZZZ"]'
});
const first = await session(browser);
const crosswalk = new Map([["AAA", "ourairports:101"], ["BBB", "ourairports:202"]]);
const verified = first.adapter.createAirportStorage({ getStorage: () => browser, crosswalk });
const migrated = verified.load();
assert.equal(migrated.start, "ourairports:101");
assert.equal(migrated.legs.length, 3);
assert.notEqual(migrated.legs[0].id, migrated.legs[1].id);
assert.equal(migrated.legs[2].destination, "legacy:ZZZ");
assert.equal(JSON.stringify(migrated.favorites), '["ourairports:101","legacy:ZZZ"]');
const documentKey = "lily-pad-saved-travel-v2";
const persisted = browser.getItem(documentKey);
const reload = await session(browser);
assert.equal(JSON.stringify(reload.adapter.airportStorage.load()), persisted);
assert.equal(browser.getItem("lily-pad-itinerary"), original);
assert.equal(browser.getItem("lily-pad-itinerary-start"), "AAA");
assert.equal(browser.getItem("lily-pad-saved-airports"), '["AAA","AAA","ZZZ"]');

const [one, two, unresolved] = reload.itinerary.loadItinerary();
reload.itinerary.updateLegDate(two.id, "2030-05-01");
reload.itinerary.removeLeg(one.id);
assert.equal(reload.itinerary.loadItinerary()[0].departureDate, "2030-05-01");
assert.equal(reload.itinerary.loadItinerary()[1].id, unresolved.id);
const afterEdit = await session(browser);
assert.equal(afterEdit.itinerary.loadItinerary().length, 2);
assert.equal(afterEdit.favorites.loadSavedAirports().length, 2);
const oldFavorite = await session(storage({ "lily-pad-saved-airports": '["AAA"]' }));
const pinnedAirport = { reference: "ourairports:101", legacyReference: "legacy:AAA" };
assert.equal(oldFavorite.favorites.isAirportSaved(pinnedAirport), true);
assert.equal(oldFavorite.favorites.toggleSavedAirport(pinnedAirport).saved, false);
assert.equal(oldFavorite.favorites.loadSavedAirports().length, 0);

const local = { id: "7", namespace: "local", reference: "ourairports:101", code: "AAA" };
const hosted = { id: "78", namespace: "hosted", reference: "ourairports:101", code: "NEW" };
const reassigned = { id: "7", namespace: "hosted", reference: "ourairports:303", code: "AAA" };
const localResolver = first.identity.createAirportResolver("local", [local], { crosswalk });
const hostedResolver = first.identity.createAirportResolver("hosted", [hosted, reassigned], { crosswalk });
assert.equal(localResolver.byIdentity(reassigned), null);
assert.equal(hostedResolver.byIdentity(local), null);
assert.equal(hostedResolver.get("legacy:AAA"), hosted);
assert.equal(hostedResolver.get("legacy:ZZZ"), null);
const ambiguous = first.identity.createAirportResolver("hosted", [hosted, { ...hosted, id: "79" }]);
assert.equal(ambiguous.get("ourairports:101"), null);

const startOnly = await session(storage({ "lily-pad-itinerary-start": "AAA" }));
assert.equal(startOnly.itinerary.loadItinerary().length, 0);
assert.equal(startOnly.itinerary.loadItineraryStart(), "legacy:AAA");
const arrival = { reference: "ourairports:202" };
startOnly.itinerary.saveLeg(local, arrival);
startOnly.itinerary.saveLeg(local, arrival);
assert.equal(startOnly.itinerary.loadItinerary().length, 2);

const unavailable = first.adapter.createAirportStorage({ getStorage() { throw Error("Blocked"); } });
assert.equal(unavailable.load().legs.length, 0);
unavailable.update(state => ({ ...state, start: "ourairports:101" }));
assert.equal(unavailable.hasUnsavedChanges, true);
assert.equal(unavailable.load().start, "ourairports:101");

{
    class Element {
        children = [];
        listeners = {};
        validity = { valid: true };
        append(...children) { this.children.push(...children); }
        replaceChildren() { this.children = []; }
        setAttribute() {}
        addEventListener(name, listener) { this.listeners[name] = listener; }
    }
    let dateInput;
    const context = createContext({ document: { createElement(tag) {
        const element = new Element();
        if (tag === "input") dateInput = element;
        return element;
    } } });
    const ui = new SourceTextModule(readFileSync(new URL("../assets/js/ui.js", import.meta.url), "utf8"), { context });
    await ui.link(() => { throw Error("Unexpected UI import"); });
    await ui.evaluate();
    const airports = new Map([["A", { code: "LHR" }], ["B", { code: "JFK" }]]);
    const changes = [];
    const render = departureDate => ui.namespace.renderItinerary(new Element(),
        [{ id: "leg1", origin: "A", destination: "B", departureDate }],
        airports, () => {}, () => {}, (_index, id, value) => changes.push([id, value]), () => {}, "A");
    render("");
    dateInput.value = "0002-01-05";
    dateInput.validity.valid = false;
    dateInput.listeners.change();
    assert.deepEqual(changes, [], "an intermediate native date must not persist or redraw");
    dateInput.value = "2099-01-05";
    dateInput.validity.valid = true;
    dateInput.listeners.change();
    render("2099-01-05");
    dateInput.listeners.change();
    dateInput.value = "";
    dateInput.listeners.change();
    assert.deepEqual(changes, [["leg1", "2099-01-05"], ["leg1", ""]]);
}
const full = first.adapter.createAirportStorage({
    getStorage: () => ({ getItem: () => null, setItem() { throw Error("Quota"); } })
});
full.update(state => ({ ...state, favorites: ["ourairports:101"] }));
assert.equal(full.hasUnsavedChanges, true);
assert.equal(full.load().favorites[0], "ourairports:101");
console.log("PASS: legacy trips, favorites, start-only data, repeated leg editing/deletion, reassignment, namespace isolation, unresolved/ambiguous references, reload and storage errors");
