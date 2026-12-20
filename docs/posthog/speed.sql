SELECT
    properties.$device_type AS device_type,
    properties.auth_method AS authorization,
    count() AS samples,
    quantile(0.95)(toFloat(properties.report_ms)) AS p95_total_ms,
    quantile(0.95)(toFloat(properties.auth_ms)) AS p95_auth_ms,
    quantile(0.95)(toFloat(properties.fetch_ms)) AS p95_fetch_ms,
    quantile(0.95)(toFloat(properties.render_ms)) AS p95_render_ms
FROM events
WHERE timestamp >= now() - INTERVAL 7 DAY AND event = 'connect_result'
    AND properties.result = 'success' AND properties.report_ms IS NOT NULL
GROUP BY device_type, authorization
ORDER BY samples DESC
