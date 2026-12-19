# Hourly economy filter

The `#filter` page generates an original PoE 2 economy **highlight layer**, inspired by FilterBlade's economy-tier approach. It does not redistribute FilterBlade/Neversink filter code or claim their validation.

Data comes from eight documented poe.ninja economy categories: Currency, Runes, Essences, SoulCores, Ritual, UniqueWeapons, UniqueArmours and UniqueAccessories. Each category's own `core.primary` and `core.rates.exalted` convert its quote to Exalted. Missing categories, empty data, invalid conversion or acquisition age over two hours reject the new generation and preserve the prior artifact. Source update timestamps are unknown and are not replaced with acquisition timestamps.

The default per-item thresholds are 100 / 10 / 1 Exalted. Exact BaseType rules produce three visual tiers. Unique variants sharing a base use the highest observed quote and a Rarity Unique guard, because unidentified drops cannot reliably be distinguished. Thin quotes are marked uncertain, not removed. There is no rare-affix appraisal, unsupported variant selector or automatic Hide rule. Unquoted previous items retain protection. Downgrades require a 20% threshold buffer and two observations at least one hour apart; upgrades are immediate. Changed thresholds explicitly reset that comparison.

User-protected bases precede market rules. Standalone downloads end in an unconditional Show. When users provide an original PoE 2 filter, only the highlight overlay is prepended (no unconditional Show), then the original text remains intact. No Continue chains or custom sounds are generated. Matching highlight rules use built-in alerts instead of reaching the base filter's alert. The input file stays in browser memory and is never uploaded. The original filter's own syntax, imports and audio dependencies remain the user's responsibility.

## Updates and access

`/api/economy-filter` requires the existing authenticated owner header. PUT requires same-origin and validates the league against the public leagues API. Profiles and two artifacts are owner/league scoped in the existing records table. Manual requests honor the one-hour success cache and ten-minute failure backoff. Rule changes during that interval apply at the next generation.

After the existing **authenticated** runner heartbeat succeeds, the Worker schedules one due profile via waitUntil. The deployed runner needs no restart or modification. A compare-and-swap lease prevents overlapping generation. Thus updates continue with the website closed **only while the local assistant is online**. No separate Codex automation or GGG account permission is created. Downloads do not automatically update files already installed in the game. Previous-version download provides recovery.

The first generation can run from a signed-in user action even when the assistant is offline. All eight categories are read concurrently once per due profile and share the existing source cache. Automatic failures retain the previous file, show the error and retry after ten minutes. The system does not promise source data changes every hour.

## Validation

`npm test` covers unit normalization, unique-base grouping, missing/stale sources, downgrade hysteresis, base composition, owner isolation, concurrent refresh and preservation after source failure. Real public-source generation was exercised for Forbidden Rites and Runes of Aldur. Structural checks are not game-parser validation: select/reload the downloaded filter in PoE 2 before relying on it.

Sources: https://poe.ninja/docs/api, https://www.pathofexile.com/item-filter/about, https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2.

## Local installation and continuous synchronization

The runner heartbeat thread checks `filter-sync.json` every 60 seconds. It requests `/api/pob/runner/filter-download` using both existing service credentials. This route returns only a uniquely enabled league's generated overlay; ambiguity fails closed. It never accepts a destination path from the cloud.

The local configuration pins a separately copied original PoE2 filter by SHA-256, an explicit league, a resolved game filter directory, and an `Atlas_Auto_*.filter` filename. OnlineFilters remains unchanged. Generated overlays are allowlisted: exact BaseType Show rules, colour/font, built-in alerts and icons; no Hide, Import, custom sound or Continue from the server. Original base rules follow unchanged. That preserves baseline strictness while market highlights rescue matching valuable drops. It does not dynamically reprice the original filter's remaining Hide rules.

Artifacts older than two hours, wrong leagues, modified base copies, edited installed files and older artifacts are rejected. Successful updates back up the previous file under `.local-pob/runner/filter-backups`, then replace through a temporary file. Hashes avoid unnecessary writes. Installed filename and timestamp appear through authenticated heartbeat status. The base copy does not automatically inherit subsequent NeverSink updates.

First select the Atlas file in game. Updating its disk contents is verified separately from game reload; no game UI or configuration file is changed automatically. To pause local writes, set `enabled` false in the local configuration. Pausing the site's hourly profile also prevents subsequent local downloads.
