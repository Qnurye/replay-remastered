SELECT
    traffic AS `来源`,
    profile AS `听歌画像`,
    screen_id AS `章节`,
    variant AS `内容版本`,
    count() AS `访次`,
    countIf(measured > 0) AS `有计时`,
    round(avgIf(active, measured > 0) / 1000, 2) AS `平均活跃秒`,
    round(sumIf(active, persistent = 1 AND measured > 0)
        / nullIf(uniqExactIf(visitor, persistent = 1 AND measured > 0), 0) / 1000, 2) AS `人均累计秒`,
    round(quantileIf(0.5)(active, measured > 0) / 1000, 2) AS `中位秒`,
    round(100 * countIf(actions > 0) / count(), 1) AS `互动访次％`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.listener_type AS profile,
        properties.screen AS screen_id,
        properties.content_variant AS variant,
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        any(distinct_id) AS visitor,
        max(if(properties.visitor_scope = 'browser', 1, 0)) AS persistent,
        countIf(event = 'screen_dwell') AS measured,
        sumIf(toInt(properties.active_ms), event = 'screen_dwell') AS active,
        countIf((event = 'tab_interaction' AND properties.outcome = 'switch')
            OR (event = 'ui_action' AND properties.control NOT IN ('menu-open', 'chapters-open', 'facts-open', 'home', 'slide-prev', 'slide-next'))) AS actions
    FROM events
    WHERE {filters} AND event IN ('screen_view', 'screen_dwell', 'tab_interaction', 'ui_action')
        AND properties.report_no IS NOT NULL AND properties.parent_screen IS NULL
    GROUP BY traffic, profile, screen_id, variant, page_id, visit_no
    HAVING countIf(event = 'screen_view') > 0
)
GROUP BY traffic, profile, screen_id, variant
ORDER BY `访次` DESC, `平均活跃秒` DESC
LIMIT 1000
