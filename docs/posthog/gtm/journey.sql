SELECT
    traffic AS `来源`,
    origin_screen AS `起点`,
    destination AS `终点`,
    method AS `方式`,
    count() AS `报告数`,
    sum(moves) AS `发起次数`,
    countIf(moves > 1) AS `重复跳转报告`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        coalesce(properties.parent_screen, properties.screen) AS origin_screen,
        properties.destination AS destination,
        properties.method AS method,
        properties.page_instance AS page_id,
        properties.report_no AS report_id,
        count() AS moves
    FROM events
    WHERE {filters} AND event = 'screen_navigation' AND properties.report_no IS NOT NULL
    GROUP BY traffic, origin_screen, destination, method, page_id, report_id
)
GROUP BY traffic, origin_screen, destination, method
ORDER BY `发起次数` DESC
LIMIT 500
