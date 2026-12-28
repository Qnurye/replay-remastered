SELECT
    rate_limits, connects, apple_reports, import_starts, import_errors,
    if(connects >= 10 AND apple_reports = 0, 1, 0) AS report_gap,
    if(import_clients >= 5 AND file_failures >= 3 AND file_failures * 100 >= import_clients * 40, 1, 0) AS import_spike,
    import_clients, file_failures, load_failures,
    if(load_failures >= 2 AND load_failures * 100 >= import_clients * 40, 1, 0) AS import_load_spike
FROM (
    SELECT
        coalesce(countIf(event = 'api_error' AND properties.status = '429' AND properties.impact = 'blocking'), 0) AS rate_limits,
        coalesce(countIf(event = 'connect_result' AND properties.authorized = true
            AND properties.result NOT IN ('auth-cancelled', 'auth-unavailable', 'popup-blocked')), 0) AS connects,
        coalesce(countIf(event = 'connect_result' AND properties.result = 'success'), 0) AS apple_reports,
        coalesce(countIf(event = 'import_start'), 0) AS import_starts,
        coalesce(countIf(event = 'import_error' AND properties.reason IN ('module-load', 'zip-extract', 'missing-csv', 'nested-zip', 'invalid-format')), 0) AS import_errors,
        uniqExactIf(distinct_id, event IN ('import_start', 'import_error', 'import_success')) AS import_clients,
        uniqExactIf(distinct_id, event = 'import_error' AND properties.reason IN ('zip-extract', 'missing-csv', 'nested-zip', 'invalid-format')) AS file_failures,
        uniqExactIf(distinct_id, event = 'import_error' AND properties.reason = 'module-load') AS load_failures
    FROM events
    WHERE timestamp >= toStartOfHour(now()) - INTERVAL 1 HOUR AND timestamp < toStartOfHour(now())
        AND (event IN ('api_error', 'connect_result') OR (
            event IN ('import_start', 'import_error', 'import_success')
            AND properties.visitor_scope IN ('browser', 'page')
            AND coalesce(properties.utm_content, '') != 'smoke'
        ))
) AS totals
