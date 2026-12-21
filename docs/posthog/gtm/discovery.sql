SELECT
    traffic AS `来源`,
    screen_id AS `页面`,
    multiIf(
        screen_id = 'color-ribbon', '下一页提示',
        screen_id = 'artists-albums', '曲目列表',
        screen_id = 'release-era', '年份大封面',
        '切换对比唱片'
    ) AS `功能`,
    count() AS `页面访次`,
    countIf(revealed > 0) AS `展示访次`,
    round(100 * countIf(revealed > 0) / count(), 1) AS `展示率百分比`,
    if(screen_id = 'color-ribbon',
        countIf(revealed > 0 AND swipe_ms >= reveal_ms AND swipe_ms <= reveal_ms + 10000 AND swiped > 0),
        NULL) AS `提示后十秒内滑动翻页访次`
FROM (
    SELECT
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        properties.screen AS screen_id,
        properties.source AS traffic,
        countIf(event = 'screen_view') AS opened,
        countIf(event = 'feature_reveal') AS revealed,
        minIf(toInt(properties.elapsed_ms), event = 'feature_reveal') AS reveal_ms,
        countIf(event = 'screen_navigation' AND properties.method = 'swipe') AS swiped,
        minIf(toInt(properties.elapsed_ms), event = 'screen_navigation' AND properties.method = 'swipe') AS swipe_ms
    FROM events
    WHERE {filters}
        AND event IN ('screen_view', 'feature_reveal', 'screen_navigation')
        AND properties.source IN ('apple-music', 'local')
        AND coalesce(properties.utm_content, '') != 'smoke'
        AND properties.screen IN ('color-ribbon', 'artists-albums', 'release-era', 'new-vs-old')
    GROUP BY page_id, visit_no, screen_id, traffic
    HAVING opened > 0
)
GROUP BY traffic, screen_id
ORDER BY traffic, screen_id
