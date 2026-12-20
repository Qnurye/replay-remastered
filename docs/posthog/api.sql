SELECT
    properties.status AS http_status,
    properties.api_group AS endpoint_group,
    properties.impact AS report_impact,
    properties.country AS country_code,
    count() AS occurrences
FROM events
WHERE timestamp >= now() - INTERVAL 2 DAY
    AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) = toDate(toTimeZone(now(), 'Asia/Shanghai')) - INTERVAL 1 DAY
    AND event = 'api_error'
GROUP BY http_status, endpoint_group, report_impact, country_code
ORDER BY occurrences DESC
LIMIT 20
