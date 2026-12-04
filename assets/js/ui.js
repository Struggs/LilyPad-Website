export function clearElement(element) {
    element.replaceChildren();
}

export function renderSearchResults(container, results, onSelect) {
    clearElement(container);

    if (!results.length) {
        const message = document.createElement("div");
        message.className = "search-result";
        message.textContent = "No airports found";
        container.append(message);
        return;
    }

    for (const airport of results) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-result";
        button.setAttribute("role", "option");

        const details = document.createElement("span");
        const city = document.createElement("strong");
        city.textContent = airport.city || airport.name;
        const subtitle = document.createElement("small");
        subtitle.textContent = `${airport.name} · ${airport.country}`;
        details.append(city, subtitle);

        const code = document.createElement("span");
        code.className = "search-result-code";
        code.textContent = airport.code;

        button.append(details, code);
        button.addEventListener("click", () => onSelect(airport));
        container.append(button);
    }
}

export function renderStartupAirportCards(
    container,
    airports,
    onSelect
) {
    clearElement(container);

    for (const airport of airports) {
        const card = document.createElement("button");

        card.type = "button";
        card.className = "route-card startup-airport-card";

        const details =
            document.createElement("div");

        details.className =
            "route-card-details";

        const airportCode =
            document.createElement("strong");

        airportCode.textContent =
            airport.code;

        const location =
            document.createElement("span");

        location.textContent = [
            airport.city || airport.name,
            airport.country
        ]
            .filter(Boolean)
            .join(", ");

        details.append(
            airportCode,
            location
        );

        const action =
            document.createElement("span");

        action.className =
            "startup-airport-action";

        action.textContent =
            "Explore →";

        card.append(
            details,
            action
        );

        card.addEventListener(
            "click",
            () => onSelect(airport)
        );

        container.append(card);
    }
}

export function renderRouteCards(
    container,
    origin,
    destinations,
    onExplore,
    onSave
) {
    clearElement(container);

    if (!destinations.length) {
        const message = document.createElement("p");

        message.className = "empty-message";

        message.textContent =
            "Route data is not available for this airport yet.";

        container.append(message);

        return;
    }

    for (const destination of destinations) {
        const card = document.createElement("article");

        card.className = "route-card";

        const details = document.createElement("div");

        details.className = "route-card-details";

        const route = document.createElement("strong");

        route.textContent =
            `${origin.code} → ${destination.code}`;

        const location = document.createElement("span");

        location.textContent = [
            destination.city,
            destination.region || destination.country
        ]
            .filter(Boolean)
            .join(", ");

        details.append(route, location);

        const actions = document.createElement("div");

        actions.className = "route-card-actions";

        const saveButton =
            document.createElement("button");

        saveButton.type = "button";

        saveButton.className =
            "route-action save-leg-button";

        saveButton.textContent = "Save";

        saveButton.addEventListener(
            "click",
            () => onSave(origin, destination)
        );

        const exploreButton =
            document.createElement("button");

        exploreButton.type = "button";

        exploreButton.className =
            "route-action explore-leg-button";

        exploreButton.textContent = "Explore";

        exploreButton.addEventListener(
            "click",
            () => onExplore(destination)
        );

        actions.append(
            saveButton,
            exploreButton
        );

        card.append(
            details,
            actions
        );

        container.append(card);
    }
}

function getTodayDateValue() {
    const today =
        new Date();

    const year =
        today.getFullYear();

    const month =
        String(
            today.getMonth() + 1
        ).padStart(
            2,
            "0"
        );

    const day =
        String(
            today.getDate()
        ).padStart(
            2,
            "0"
        );

    return `${year}-${month}-${day}`;
}

function formatDateForDisplay(
    dateValue
) {
    if (!dateValue) {
        return "";
    }

    const [
        year,
        month,
        day
    ] = dateValue
        .split("-")
        .map(Number);

    const date =
        new Date(
            year,
            month - 1,
            day
        );

    return date.toLocaleDateString(
        undefined,
        {
            month: "long",
            day: "numeric",
            year: "numeric"
        }
    );
}

export function renderItinerary(
    container,
    itinerary,
    airportsByCode,
    onRemove,
    onBook,
    onDateChange,
    onBookAll,
    itineraryStartCode
) {
    clearElement(container);

    if (!itinerary.length) {
    const startAirport =
        airportsByCode.get(
            itineraryStartCode
        );

    if (!startAirport) {
        const message =
            document.createElement("p");

        message.className =
            "empty-message";

        message.textContent = itineraryStartCode
            ? `Saved start airport ${itineraryStartCode.replace(/^legacy:/, "")} could not be resolved.`
            : "Save a current airport to begin your journey.";

        container.append(message);

        return;
    }

    const startCard =
        document.createElement("section");

    startCard.className =
        "itinerary-start-only";

    const label =
        document.createElement("small");

    label.textContent =
        "TRIP START";

    const name =
        document.createElement("strong");

    name.textContent =
        `${startAirport.city || startAirport.name} (${startAirport.code})`;

    const message =
        document.createElement("p");

    message.textContent =
        "Explore another connected airport and save it to create your first flight.";

    startCard.append(
        label,
        name,
        message
    );

    container.append(
        startCard
    );

    return;
}

    const firstLeg = itinerary[0];

    const finalLeg =
        itinerary[itinerary.length - 1];

    const startAirport =
        airportsByCode.get(firstLeg.origin);

    const endAirport =
        airportsByCode.get(
            finalLeg.destination
        );

    if (startAirport && endAirport) {
        const summary =
            document.createElement("section");

        summary.className =
            "itinerary-summary";

        const start =
            document.createElement("div");

        start.className =
            "itinerary-endpoint";

        const startLabel =
            document.createElement("small");

        startLabel.textContent =
            "START";

        const startName =
            document.createElement("strong");

        startName.textContent =
            `${startAirport.city || startAirport.name} (${startAirport.code})`;

        start.append(
            startLabel,
            startName
        );

        const arrow =
            document.createElement("span");

        arrow.className =
            "itinerary-summary-arrow";

        arrow.textContent = "→";

        const finish =
            document.createElement("div");

        finish.className =
            "itinerary-endpoint";

        const finishLabel =
            document.createElement("small");

        finishLabel.textContent =
            endAirport.id === startAirport.id
                ? "RETURN"
                : "CURRENT END";

        const finishName =
            document.createElement("strong");

        finishName.textContent =
            `${endAirport.city || endAirport.name} (${endAirport.code})`;

        finish.append(
            finishLabel,
            finishName
        );

        summary.append(
            start,
            arrow,
            finish
        );

        container.append(summary);

        const bookingPanel =
        document.createElement("section");

        bookingPanel.className =
            "itinerary-book-all-panel";


        const bookingPanelText =
            document.createElement("div");

        bookingPanelText.className =
            "itinerary-book-all-text";


        const bookingTitle =
            document.createElement("strong");

        bookingTitle.textContent =
            "Book your full trip";


        const bookingMessage =
            document.createElement("small");


        const bookAllButton =
            document.createElement("button");

        bookAllButton.type =
            "button";

        bookAllButton.className =
            "book-all-button";


        const missingDateCount =
            itinerary.filter(leg => {
                return !leg.departureDate;
            }).length;


        const brokenConnectionCount =
            itinerary.reduce(
                (
                    count,
                    leg,
                    index
                ) => {
                    if (index === 0) {
                        return count;
                    }

                    const previousLeg =
                        itinerary[index - 1];

                    const isConnected =
                        previousLeg.destination ===
                        leg.origin;

                    return isConnected
                        ? count
                        : count + 1;
                },
    0
);


const itineraryIsReady =
    missingDateCount === 0 &&
    brokenConnectionCount === 0;


if (missingDateCount > 0) {
    const flightWord =
        missingDateCount === 1
            ? "flight needs"
            : "flights need";

    bookingMessage.textContent =
        `${missingDateCount} ${flightWord} a departure date.`;

    bookAllButton.textContent =
        "Add All Dates";

    bookAllButton.disabled =
        true;
} else if (
    brokenConnectionCount > 0
) {
    const connectionWord =
        brokenConnectionCount === 1
            ? "connection"
            : "connections";

    bookingMessage.textContent =
        `${brokenConnectionCount} broken ${connectionWord} must be fixed.`;

    bookAllButton.textContent =
        "Check Route";

    bookAllButton.disabled =
        true;
} else {
    const searchCount =
        Math.ceil(
            itinerary.length / 5
        );

    const searchWord =
        searchCount === 1
            ? "search"
            : "searches";

    bookingMessage.textContent =
        `${itinerary.length} flights will open in ${searchCount} Google Flights ${searchWord}.`;

    bookAllButton.textContent =
        "Book All Flights";

    bookAllButton.disabled =
        false;
}


bookAllButton.addEventListener(
    "click",
    () => {
        if (!itineraryIsReady) {
            return;
        }

        onBookAll();
    }
);


bookingPanelText.append(
    bookingTitle,
    bookingMessage
);

bookingPanel.append(
    bookingPanelText,
    bookAllButton
);

container.append(
    bookingPanel
);

    }

    itinerary.forEach((leg, index) => {
        const resolvedOrigin =
            airportsByCode.get(leg.origin);

        const resolvedDestination =
            airportsByCode.get(
                leg.destination
            );

        const unresolved = reference => ({
            code: reference.replace(/^legacy:/, ""), name: "Unresolved airport"
        });
        const origin = resolvedOrigin ?? unresolved(leg.origin);
        const destination = resolvedDestination ?? unresolved(leg.destination);

        const item =
            document.createElement("article");

        item.className =
            "itinerary-leg";

        const number =
            document.createElement("span");

        number.className =
            "itinerary-leg-number";

        number.textContent =
            String(index + 1);

        const details =
            document.createElement("div");

        details.className =
            "itinerary-leg-details";

        const route =
            document.createElement("strong");

        route.textContent =
            `${origin.code} → ${destination.code}`;

        const location =
            document.createElement("small");

        location.textContent =
            `${origin.city || origin.name} to ` +
            `${destination.city || destination.name}`;

        const dateField =
        document.createElement("label");

        dateField.className =
            "itinerary-date-field";

        const dateLabel =
            document.createElement("span");

        dateLabel.textContent =
            "Departure date";

        const dateInput =
            document.createElement("input");

        dateInput.type = "date";

        dateInput.className =
            "itinerary-date-input";

        dateInput.value =
        leg.departureDate || "";

        const previousLeg =
            index > 0
                ? itinerary[index - 1]
                : null;

        const previousDate =
            previousLeg?.departureDate || "";

        const todayDate =
            getTodayDateValue();

        /*
            The date cannot be earlier than today
            or earlier than the previous flight.
        */

        dateInput.min =
            previousDate > todayDate
                ? previousDate
                : todayDate;
        dateInput.max = "9999-12-31";

        dateInput.setAttribute(
            "aria-label",
            `Departure date for ${origin.code} to ${destination.code}`
        );

        if (previousDate) {
            dateInput.title =
                `Choose ${formatDateForDisplay(previousDate)} or later.`;
        } else {
            dateInput.title =
                "Choose today or a future date.";
        }

        dateInput.addEventListener(
            "change",
            () => {
                const value = dateInput.value;
                // Native date controls report intermediate values while editing their segments.
                if (!dateInput.validity.valid || value === (leg.departureDate || "")) return;
                onDateChange(
                    index,
                    leg.id,
                    value
                );
            }
        );

        const dateHelp =
        document.createElement("small");

        dateHelp.className =
            "itinerary-date-help";

        if (previousDate) {
            dateHelp.textContent =
                `Must be ${formatDateForDisplay(previousDate)} or later`;
        } else {
            dateHelp.textContent =
                "Today or later";
        }

        dateField.append(
            dateLabel,
            dateInput,
            dateHelp
        );

        details.append(
            route,
            location,
            dateField
        );

        const actions =
            document.createElement("div");

        actions.className =
            "itinerary-leg-actions";

        const bookButton =
            document.createElement("button");

        bookButton.type = "button";

        bookButton.className =
            "book-leg-button";

        bookButton.textContent =
            "Book";
        bookButton.disabled = !resolvedOrigin || !resolvedDestination;

        bookButton.addEventListener(
            "click",
            () => onBook(
                origin,
                destination
            )
        );

        const removeButton =
            document.createElement("button");

        removeButton.type = "button";

        removeButton.className =
            "remove-leg-button";

        removeButton.textContent =
            "Remove";

        removeButton.addEventListener(
            "click",
            () => onRemove(leg.id)
        );

        actions.append(
            bookButton,
            removeButton
        );

        item.append(
            number,
            details,
            actions
        );

        container.append(item);
    });
}

export function updateAirportBadge(nameElement, codeElement, airport) {
    nameElement.textContent = airport.name;
    codeElement.textContent = `${airport.code}${airport.icao ? ` / ${airport.icao}` : ""}`;
}

export function setStatus(element, message, state = "ready") {
    element.textContent = message;
    element.dataset.state = state;
}
