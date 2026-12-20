SELECT
    traffic AS `来源`,
    screen_id AS `页面`,
    control_id AS `动作`,
    sum(activations) AS `触发次数`,
    uniqExactIf(visitor, persistent = 1) AS `访客`,
    count() AS `使用访次`,
    countIf(activations > 1) AS `重复使用访次`,
    sum(keyboard) AS `非指针触发`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.screen AS screen_id,
        properties.control AS control_id,
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        any(distinct_id) AS visitor,
        max(if(properties.visitor_scope = 'browser', 1, 0)) AS persistent,
        count() AS activations,
        countIf(properties.input_method = 'keyboard') AS keyboard
    FROM events
    WHERE {filters} AND event = 'ui_action'
    GROUP BY traffic, screen_id, control_id, page_id, visit_no
)
GROUP BY traffic, screen_id, control_id
ORDER BY `触发次数` DESC
LIMIT 500
