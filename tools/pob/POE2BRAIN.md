# poe2brain local integration

Based on poe2brain by lifan-builds (https://github.com/lifan-builds/poe2brain).

The upstream package is GPL-3.0-only with the attribution requirements in its ATTRIBUTION.md. Its original source, LICENSE and ATTRIBUTION.md remain intact in the local checkout. Atlas does not bundle upstream Python or Lua code into its website assets. The original Atlas adapter invokes the separately installed upstream package over a local JSON subprocess boundary; it is not a relicensing of upstream code. If redistributing that package, include the required license, attribution and corresponding source.

## Pinned installation (Windows, Python 3.12)

- Upstream: `https://github.com/lifan-builds/poe2brain.git`
- Commit: `7bb2d35ac5738adbeb72077c157ecd129956c18c`, package `0.2.6`.
- Checkout: `.local-pob/integrations/poe2brain` (ignored).
- Virtual environment: `.local-pob/integrations/brain-env` (ignored).
- Set `POE2BRAIN_CACHE_DIR` to the absolute `.local-pob/integrations/brain-cache` path.
- Bootstrap the separate runtime with the environment's Python: `from poe2brain.pob.bootstrap import bootstrap_pob2_runtime; bootstrap_pob2_runtime(force=True)`. Use force only for a new integration cache; it may replace that cache.
- Runtime manifest pins PoB commit `5b1fd93cb70fa032c8ad8643bf7cd9b8d55d55c1`. The user's existing PoB installation is not replaced.

To reproduce, clone and checkout the exact commit, create the venv with Python 3.12, then use its Python to `-m pip install .local-pob/integrations/poe2brain`. Review upgrades before changing the pins. Installation/bootstrap require network access; report analysis uses local XML with automatic bootstrap disabled and a rejecting HTTP transport. Build codes go over stdin, never process arguments. No account credentials are passed to poe2brain.

## Report contract

All new runner calculations attach `brain_audit` to the report. An unavailable installation, failed audit, or five minute timeout preserves the base analysis and displays a visible audit state. The independent audit does not change item rankings, baseline stats, or original build files. Original configuration and conservative boss scenario metrics are calculated by the same independent runtime. They must not be subtracted from the older Atlas engine's baseline.

The UI shows the selected skill, scenario, upstream/runtime version, conditions adjusted, warnings and unknown modifier count. In particular, per-totem DPS is not total build damage. A completed audit is not certification of game-patch compatibility, boss readiness, or all build mechanics. Old reports have no audit until recalculated. The runtime manifest participates in the runner cache fingerprint.

The initial audit-only integration did not enable market or crafting tools. The player workflows below extend that boundary; live Trade2 listings remain disabled.

## Player workflows (2026-12-03)

The Brain tools workspace now exposes five queued workflows through `brain_tools.py`:

- `sleeper`: query an upstream audited build index by selected league, playstyle and skill. Eight results maximum, no cross-season fallback. Empty indices are shown as empty; the pinned upstream had no Runes of Aldur audited samples in the verification run. A local index query is not a full live ladder scan.
- `farming`: combine the current local build with upstream market liquidity/context scoring. Show actual market snapshot count and fetched time. This is not measured profit/hour and does not verify executable listings.
- `regex`: build-aware English-client search expressions for map hazards, tablets, vendors, relics and optional stash keywords. Limit copied strings to 50 characters. Sample match counts are not proof that every dangerous modifier is detected.
- `filter`: explicitly extract `BuildFilterContext` from local XML before generation. Simply passing `pob_code` to a generator without a build service leaves this context empty in upstream 0.2.6. Generate an independent file with offline economy references, report upstream validation, and never install over an existing filter. Current test: Arc context, 42 blocks, zero structural diagnostics; game loading not tested. No custom sound pack or audio preview yet.
- `craft`: fixed-seed 1,000-trial upstream plan for up to three target modifiers. Show P50/P80/P95 in Exalted, explicit manual/reference price status, budget warning and buy quote. Reference pricing is not current market pricing; P80 is not a success probability or spending cap.

Results use owner-scoped `brain_result` records, separate from character `analysis` records. Jobs carry allowlisted tool options, not executable commands. Build-bound tools reject a season that differs from the configured local character. Each result is linked by the queue's exact report ID; failed jobs never masquerade as success. The existing runner remains outbound-only and serializes calculations.

Pending: stat-weight-driven live Trade2, quality/rune top-off with material costs, live order-book arbitrage and custom sound/light preview. These are explicitly labeled pending in the UI. No automatic transactions or account-cookie collection are introduced.

## Verification

Run `python -m unittest discover -s tools/pob -p 'test_*.py'`, `npm test`, and `npm run build`. Smoke-test `brain_link.audit_build` with a known PoB2 code; inspect the returned status, selected skill, metrics, and warnings. Do not commit private codes or local report files.
