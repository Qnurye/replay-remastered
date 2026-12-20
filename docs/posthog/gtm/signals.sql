SELECT
    traffic AS `来源`,
    screen_id AS `页面`,
    multiIf(returns >= 2 AND (repeats > 0 OR blocks >= 2), '两种信号',
        returns >= 2, '反复探索', '可能受阻') AS `行为信号`,
    count() AS `访次`,
    sum(repeats) AS `邻近连点`,
    sum(blocks) AS `Tab受阻`,
    sum(returns) AS `快速切回`,
    countIf(progress > last_signal) AS `随后有进展`,
    round(100 * countIf(progress > last_signal) / count(), 1) AS `进展率％`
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
        countIf(event = 'gesture' AND properties.control NOT IN ('tab-bar', 'background') AND properties.rapid_repeat = true) AS repeats,
        countIf(event = 'tab_interaction' AND properties.outcome = 'blocked') AS blocks,
        countIf(event = 'tab_interaction' AND properties.backtrack = true) AS returns,
        maxIf(toInt(properties.seq),
            (event = 'gesture' AND properties.control NOT IN ('tab-bar', 'background') AND properties.rapid_repeat = true)
            OR (event = 'tab_interaction' AND (properties.backtrack = true OR properties.outcome = 'blocked'))
        ) AS last_signal,
        maxIf(toInt(properties.seq),
            event = 'screen_navigation'
            OR (event = 'tab_interaction' AND properties.outcome = 'switch')
            OR (event = 'ui_action' AND properties.control IN ('connect', 'reconnect', 'poster-connect', 'poster-save', 'poster-share'))
        ) AS progress
    FROM events
    WHERE {filters} AND event IN ('gesture', 'tab_interaction', 'ui_action', 'screen_navigation')
    GROUP BY traffic, screen_id, page_id, visit_no
    HAVING returns >= 2 OR repeats > 0 OR blocks >= 2
)
GROUP BY traffic, screen_id, `行为信号`
ORDER BY `访次` DESC
LIMIT 200
