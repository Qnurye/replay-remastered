SELECT
    properties.ref AS channel,
    properties.utm_campaign AS campaign,
    properties.utm_content AS content_tag,
    uniqExactIf(distinct_id, event = 'page_view' AND properties.visitor_scope = 'browser') AS visitors,
    countIf(event = 'page_view') AS page_views,
    countIf(event = 'demo_start') AS demos,
    countIf(event = 'demo_end') AS demo_ends,
    countIf(event = 'connect_click') AS connects,
    countIf(event = 'report_ready' AND properties.source = 'apple-music') AS apple_reports,
    countIf(event = 'report_ready' AND properties.source = 'local') AS local_reports,
    countIf(event = 'report_end') AS poster_reached,
    countIf(event = 'poster_save') AS saves,
    countIf(event = 'poster_share') AS shares
FROM events
WHERE timestamp >= now() - INTERVAL 2 DAY
    AND toDate(toTimeZone(timestamp, 'Asia/Shanghai')) = toDate(toTimeZone(now(), 'Asia/Shanghai')) - INTERVAL 1 DAY
    AND event IN ('page_view', 'demo_start', 'demo_end', 'connect_click', 'report_ready', 'report_end', 'poster_save', 'poster_share')
GROUP BY channel, campaign, content_tag
ORDER BY visitors DESC, apple_reports DESC, local_reports DESC, connects DESC
