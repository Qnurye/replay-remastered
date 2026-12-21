SELECT
    substring(toString(page_id), 1, 8) AS `临时页号`,
    ordinal AS `序号`,
    elapsed AS `毫秒`,
    traffic AS `来源`,
    screen_id AS `页面`,
    action AS `操作`,
    detail AS `目标或结果`,
    gap AS `间隔毫秒`,
    duration AS `时长毫秒`,
    turns AS `转向`,
    trajectory AS `网格轨迹`
FROM (
    SELECT
        properties.page_instance AS page_id,
        toInt(properties.seq) AS ordinal,
        toInt(properties.elapsed_ms) AS elapsed,
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.screen AS screen_id,
        multiIf(event = 'gesture', concat(toString(properties.pointer), ' · ', toString(properties.gesture_kind)),
            event = 'tab_interaction', concat(toString(properties.input_method), ' · ', toString(properties.outcome)),
            event = 'screen_navigation', toString(properties.method),
            event = 'ui_action', toString(properties.input_method),
            event) AS action,
        multiIf(event = 'tab_interaction', concat(toString(properties.from_tab), ' → ', toString(properties.to_tab)),
            event = 'screen_navigation', toString(properties.destination),
            event = 'feature_reveal', toString(properties.feature),
            event = 'screen_dwell', toString(properties.end_reason),
            coalesce(toString(properties.control), '')) AS detail,
        toInt(properties.interval_ms) AS gap,
        toInt(coalesce(properties.duration_ms, properties.active_ms)) AS duration,
        toInt(properties.direction_changes) AS turns,
        properties.path_grid AS trajectory,
        timestamp AS recorded
    FROM events
    WHERE {filters} AND event IN ('screen_view', 'screen_dwell', 'screen_navigation', 'gesture', 'ui_action', 'tab_interaction', 'feature_reveal')
    ORDER BY recorded DESC, ordinal DESC
    LIMIT 200
)
ORDER BY max(recorded) OVER (PARTITION BY page_id) DESC, page_id, ordinal
LIMIT 200
