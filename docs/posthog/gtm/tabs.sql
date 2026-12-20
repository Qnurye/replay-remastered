SELECT
    traffic AS `来源`,
    bar AS `Tab位置`,
    uniqExactIf(visitor, persistent = 1) AS `看见的访客`,
    uniqExactIf(visitor, persistent = 1 AND switches > 0) AS `切换的访客`,
    count() AS `曝光访次`,
    round(100 * countIf(switches > 0) / count(), 1) AS `切换访次％`,
    sum(switches) AS `生效次数`,
    sum(returns) AS `5秒内切回`,
    countIf(returns >= 2) AS `反复切换访次`,
    max(switches) AS `单次最多切换`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.tab_bar AS bar,
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        any(distinct_id) AS visitor,
        max(if(properties.visitor_scope = 'browser', 1, 0)) AS persistent,
        countIf(event = 'tab_interaction' AND properties.outcome = 'switch') AS switches,
        countIf(event = 'tab_interaction' AND properties.backtrack = true) AS returns
    FROM events
    WHERE {filters} AND event IN ('tab_exposure', 'tab_interaction')
    GROUP BY traffic, bar, page_id, visit_no
    HAVING countIf(event = 'tab_exposure') > 0
)
GROUP BY traffic, bar
ORDER BY `曝光访次` DESC, `生效次数` DESC
LIMIT 50
