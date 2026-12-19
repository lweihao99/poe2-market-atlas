# Automatic season analysis

The private site's season page queues `season_meta` when the selected league has no recent successful job. The existing outbound Windows runner claims it. No incoming network port or new cloud schedule is required.

1. The collector opens an isolated, normally minimized instance of installed Microsoft Edge through Playwright 1.56.0. It resolves the league link from the rendered public league list, checks the selected league and level filter, and reads only visible aggregate text. It never directly calls builds/profile APIs, inspects network payloads or exports character records. Access challenges and unavailable leagues fail without fallback.
2. The runner reads up to three existing site economy categories (Currency, Runes, UniqueJewels), preserving category, quote currency, retrieval time and activity metric. Partial failures remain explicit.
3. Codex runs read-only with the installed `poe2-season-meta`, `poe2-market-data-quality`, `poe2-build-demand`, and `poe2-market-radar` instructions. It analyzes the collected inputs without tools. The report records skill names and SHA-256 fingerprints. No site credential or private PoB is included in its prompt.
4. The runner rejects any model modification of source statistics. The server validates the snapshot and exact task league, then writes an owner-scoped `meta_snapshot`. The page polls for completion, excludes unrelated seasons, and shows analysis plus provenance.

Successful jobs are reused for one hour, failures for ten minutes. Refresh does not bypass this limit. Only the active visible season page requests further refreshes; this is on-demand automation, not an always-running crawler. A source may not refresh as frequently as the reader.

Requires the Windows runner, installed Edge, logged-in Codex CLI, the four skills, and `.local-pob/meta-browser-env` with `playwright==1.56.0`. Codex analysis consumes the user's existing Codex allowance. It does not depend on the chat's browser session. The installed Edge is reused only as an executable; personal profiles/cookies are never loaded. Only the dedicated `.local-pob/meta-browser-profile` retains user-completed public-site verification. Run `season_collect.py` with stdin JSON `{"verify":true}` in the browser environment to open the verification window, then manually complete verification and close it. Never solve or bypass challenges programmatically.

Checks: unit coverage includes source/league mismatch, multiselect percentages, generic rarity labels, server result isolation and cache reuse. End-to-end verification should switch at least two leagues via the page and observe newly collected reports. Publication alone does not establish collector availability.
