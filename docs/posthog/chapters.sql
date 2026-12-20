SELECT
    properties.source AS report_source,
    properties.demo_variant AS sample_name,
    toInt(properties.chapter) AS chapter_no,
    uniqExactIf(distinct_id, properties.visitor_scope = 'browser') AS visitors,
    count() AS views
FROM events
WHERE timestamp >= now() - INTERVAL 7 DAY AND event = 'chapter_view'
GROUP BY report_source, sample_name, chapter_no
ORDER BY report_source, sample_name, chapter_no
