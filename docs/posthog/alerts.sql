SELECT
    rate_limits, connects, apple_reports, import_starts, import_errors,
    if(connects >= 10 AND apple_reports = 0, 1, 0) AS report_gap,
    if(import_starts >= 5 AND import_errors >= 3 AND import_errors * 100 >= import_starts * 40, 1, 0) AS import_spike
FROM (
    SELECT
        coalesce(countIf(event = 'api_error' AND properties.status = '429' AND properties.impact = 'blocking'), 0) AS rate_limits,
        coalesce(countIf(event = 'connect_result' AND properties.authorized = true
            AND properties.result NOT IN ('auth-cancelled', 'auth-unavailable', 'popup-blocked')), 0) AS connects,
        coalesce(countIf(event = 'connect_result' AND properties.result = 'success'), 0) AS apple_reports,
        coalesce(countIf(event = 'import_start'), 0) AS import_starts,
        coalesce(countIf(event = 'import_error' AND properties.reason IN ('module-load', 'zip-extract', 'missing-csv', 'invalid-format')), 0) AS import_errors
    FROM events
    WHERE timestamp >= toStartOfHour(now()) - INTERVAL 1 HOUR AND timestamp < toStartOfHour(now())
        AND event IN ('api_error', 'connect_result', 'import_start', 'import_error')
) AS totals
