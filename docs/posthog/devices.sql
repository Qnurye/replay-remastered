SELECT
    properties.$device_type AS device_type,
    properties.$os AS os_family,
    properties.$browser AS browser_family,
    properties.in_app_browser AS embedded,
    uniqExactIf(distinct_id, event = 'page_view' AND properties.visitor_scope = 'browser') AS visitors,
    countIf(event = 'page_view') AS page_views,
    countIf(event = 'page_view' AND properties.visitor_scope = 'page') AS transient_views,
    countIf(event = 'connect_result' AND properties.result = 'popup-blocked') AS popup_blocked,
    countIf(event = 'report_ready') AS reports,
    countIf(event = 'poster_export_error') AS export_errors
FROM events
WHERE timestamp >= now() - INTERVAL 2 DAY
    AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) = toDate(toTimeZone(now(), 'Asia/Shanghai')) - INTERVAL 1 DAY
    AND event IN ('page_view', 'connect_result', 'report_ready', 'poster_export_error')
    AND properties.visitor_scope IN ('browser', 'page')
GROUP BY device_type, os_family, browser_family, embedded
ORDER BY visitors DESC, page_views DESC, reports DESC
LIMIT 30
