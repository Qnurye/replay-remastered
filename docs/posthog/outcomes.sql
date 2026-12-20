SELECT
    visitors, page_views, transient_views, connects, apple_reports,
    round(100.0 * apple_reports / nullIf(connects, 0), 1) AS reports_per_100_connects,
    cancellations, popup_blocked, import_starts, standalone_imports, enrichments, no_plays, import_errors,
    round(100.0 * import_errors / nullIf(import_starts, 0), 1) AS errors_per_100_imports,
    poster_visits, poster_arrivals, reports_from_poster
FROM (
    SELECT
        uniqExactIf(distinct_id, event = 'page_view' AND properties.visitor_scope = 'browser') AS visitors,
        countIf(event = 'page_view') AS page_views,
        countIf(event = 'page_view' AND properties.visitor_scope = 'page') AS transient_views,
        countIf(event = 'connect_click') AS connects,
        countIf(event = 'report_ready' AND properties.source = 'apple-music') AS apple_reports,
        countIf(event = 'connect_result' AND properties.result = 'auth-cancelled') AS cancellations,
        countIf(event = 'connect_result' AND properties.result = 'popup-blocked') AS popup_blocked,
        countIf(event = 'import_start') AS import_starts,
        countIf(event = 'import_success' AND properties.import_mode = 'standalone') AS standalone_imports,
        countIf(event = 'import_success' AND properties.import_mode = 'enrich') AS enrichments,
        countIf(event = 'import_error' AND properties.reason = 'no-plays-in-year') AS no_plays,
        countIf(event = 'import_error' AND coalesce(properties.reason, '') != 'no-plays-in-year') AS import_errors,
        countIf(event = 'poster_visit') AS poster_visits,
        countIf(event = 'page_view' AND properties.entry = 'poster') AS poster_arrivals,
        countIf(event = 'report_ready' AND properties.ref = 'poster') AS reports_from_poster
    FROM events
    WHERE timestamp >= now() - INTERVAL 2 DAY
        AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) = toDate(toTimeZone(now(), 'Asia/Shanghai')) - INTERVAL 1 DAY
        AND event IN ('page_view', 'connect_click', 'connect_result', 'report_ready', 'import_start', 'import_success', 'import_error', 'poster_visit')
) AS totals
