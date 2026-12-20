SELECT
    traffic AS `来源`,
    screen_id AS `页面`,
    count() AS `进入次数`,
    countIf(measured > 0) AS `有计时`,
    uniqExactIf(visitor, persistent = 1) AS `访客`,
    round(avgIf(active, measured > 0) / 1000, 2) AS `平均活跃秒`,
    round(sumIf(active, persistent = 1 AND measured > 0)
        / nullIf(uniqExactIf(visitor, persistent = 1 AND measured > 0), 0) / 1000, 2) AS `人均累计秒`,
    round(quantileIf(0.5)(active, measured > 0) / 1000, 2) AS `中位秒`,
    round(quantileIf(0.9)(active, measured > 0) / 1000, 2) AS `P90秒`,
    round(avgIf(visible, measured > 0) / 1000, 2) AS `平均可见秒`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.screen AS screen_id,
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        any(distinct_id) AS visitor,
        max(if(properties.visitor_scope = 'browser', 1, 0)) AS persistent,
        countIf(event = 'screen_dwell') AS measured,
        sumIf(toInt(properties.active_ms), event = 'screen_dwell') AS active,
        sumIf(toInt(properties.visible_ms), event = 'screen_dwell') AS visible
    FROM events
    WHERE {filters} AND event IN ('screen_view', 'screen_dwell')
    GROUP BY traffic, screen_id, page_id, visit_no
    HAVING countIf(event = 'screen_view') > 0
)
GROUP BY traffic, screen_id
ORDER BY `平均活跃秒` DESC, `进入次数` DESC
LIMIT 200
