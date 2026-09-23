# Lily Pad

Static airport-exploration prototype.

## Run locally

From the `lily-pad` folder:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

Do not open `index.html` directly because browsers block local `fetch()` requests for the CSV and JSON files.

## Data

- `data/world-airports.csv`: airport identity and coordinates.
- `data/routes.json`: small sample route map. It is not yet a complete live nonstop-flight database.

## Security

- No accounts, passwords, private data, or API keys.
- CSV values are inserted with `textContent`, not raw HTML.
- Airport codes and coordinates are validated.
- A starter Content Security Policy is included.
- `_headers` contains deploy-time headers for hosts that support this format.

## Next milestone

Replace the sample `routes.json` with a properly licensed and regularly updated route source.
