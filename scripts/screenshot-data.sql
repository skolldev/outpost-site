-- Screenshot data fixes for the marketing capture.
--
-- Run against the compose DB:
--   docker compose exec -T db psql -U outpost -d outpost -v ON_ERROR_STOP=1 \
--     < ../outpost-site/scripts/screenshot-data.sql
--
-- Two problems this fixes, both of which made a page unusable as a screenshot:
--
--  1. `artifact_bundle_release` was empty, so /releases showed 0 bundles /
--     0 artifacts for every Project even though 14 real artifacts exist.
--     Only the join row was ever missing - the artifacts themselves are
--     genuine sentry-cli output.
--
--  2. Uptime had one monitor at 100% success, so the availability stripe was
--     an unbroken green bar with no Incident anywhere. The failures below are
--     FABRICATED, and are the only invented data on the site. Alex approved
--     this explicitly; see HANDOVER.md.
--
-- Reverting: everything added here is either monitor 2 (cascades) or a failed
-- check. See the end of this file.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Link the Angular artifact bundle to the Release it was built from.
-- ---------------------------------------------------------------------------
-- Bundle 1 is the real `pnpm demo:prod` upload: 6 minified chunks + their 6
-- source maps, keyed by Debug ID. Bundle 2 is a 989-byte `app.js` smoke test -
-- deliberately left unlinked so the expanded Release row shows only real
-- application chunks.

INSERT INTO artifact_bundle_release (bundle_id, project_id, release)
VALUES (1, 1, 'shop-frontend@1.5.0')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2a. A past outage on the existing monitor, so the stripe has shape.
-- ---------------------------------------------------------------------------
-- Two days, two severities, because one flat red bar reads as a rendering bug
-- rather than an incident. The stripe thresholds in uptime.ts are:
--   failures = 0 → success   ·   uptime >= 98% → warn   ·   below → error
--
-- Jul 23: a 12-minute hard outage → red.

INSERT INTO uptime_check (monitor_id, checked_at, success, status_code, latency_ms, error)
SELECT 1,
       timestamptz '2026-07-23 09:14:00+00' + (n * interval '1 minute'),
       false,
       503,
       (2400 + random() * 900)::int,
       'HTTP 503'
FROM generate_series(0, 11) AS n;

-- Jul 25: a brief blip → amber.

INSERT INTO uptime_check (monitor_id, checked_at, success, status_code, latency_ms, error)
SELECT 1,
       timestamptz '2026-07-25 17:41:00+00' + (n * interval '1 minute'),
       false,
       502,
       (1800 + random() * 600)::int,
       'HTTP 502'
FROM generate_series(0, 2) AS n;

-- The Jul 23 streak crossed FAILURES_TO_OPEN_INCIDENT (3), so a closed
-- incident belongs with it. Not rendered anywhere - /overview returns only
-- open incidents - but the row keeps the data coherent with what the real
-- UptimeCheckService would have written.

INSERT INTO uptime_incident (monitor_id, opened_at, closed_at, last_error)
VALUES (1, timestamptz '2026-07-23 09:16:00+00', timestamptz '2026-07-23 09:26:00+00', 'HTTP 503');

-- ---------------------------------------------------------------------------
-- 2b. A second monitor, currently down, to show the Incident banner.
-- ---------------------------------------------------------------------------
-- `next_check_at` is pushed a year out so UptimeScheduler never probes this
-- URL during capture - a single successful probe would close the incident and
-- the banner would vanish mid-run.

INSERT INTO uptime_monitor (project_id, environment, url, interval_seconds, timeout_seconds,
                            consecutive_failures, next_check_at, created_at)
VALUES (1, 'dev', 'http://localhost:8080/api/products', 300, 10,
        4, now() + interval '1 year', timestamptz '2026-07-19 07:30:00+00');

-- Ten days of healthy history at the monitor's own 5-minute interval, ending
-- 40 minutes ago. Latency wanders a little; a constant value looks generated.

INSERT INTO uptime_check (monitor_id, checked_at, success, status_code, latency_ms, error)
SELECT (SELECT max(id) FROM uptime_monitor),
       ts,
       true,
       200,
       (38 + random() * 34)::int,
       NULL
FROM generate_series(timestamptz '2026-07-19 07:30:00+00',
                     now() - interval '40 minutes',
                     interval '5 minutes') AS ts;

-- The last 40 minutes: the outage that is still open. Eight consecutive
-- failures, well past the 3 that open an incident.

INSERT INTO uptime_check (monitor_id, checked_at, success, status_code, latency_ms, error)
SELECT (SELECT max(id) FROM uptime_monitor),
       now() - interval '40 minutes' + (n * interval '5 minutes'),
       false,
       503,
       (9800 + random() * 400)::int,
       'HTTP 503'
FROM generate_series(0, 7) AS n;

INSERT INTO uptime_incident (monitor_id, opened_at, last_error)
VALUES ((SELECT max(id) FROM uptime_monitor), now() - interval '30 minutes', 'HTTP 503');

COMMIT;

-- ---------------------------------------------------------------------------
-- To revert
-- ---------------------------------------------------------------------------
--   DELETE FROM uptime_monitor WHERE url = 'http://localhost:8080/api/products';
--   DELETE FROM uptime_check WHERE monitor_id = 1 AND NOT success;
--   DELETE FROM uptime_incident WHERE monitor_id = 1;
--   DELETE FROM artifact_bundle_release WHERE bundle_id = 1;
-- (Monitor deletion cascades to its checks and incidents. Monitor 1 has no
-- genuine failures, so deleting all of its failed checks is exact.)
