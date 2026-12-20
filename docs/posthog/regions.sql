SELECT
    properties.country AS country_code,
    properties.region AS region_name,
    properties.city AS city_name,
    properties.timezone AS network_timezone,
    uniqExactIf(distinct_id, properties.visitor_scope = 'browser') AS visitors,
    count() AS page_views,
    countIf(properties.visitor_scope = 'page') AS transient_views
FROM events
WHERE timestamp >= now() - INTERVAL 7 DAY AND event = 'page_view'
GROUP BY country_code, region_name, city_name, network_timezone
ORDER BY visitors DESC, page_views DESC
LIMIT 100
