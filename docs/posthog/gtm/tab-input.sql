SELECT
    multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS `来源`,
    properties.tab_bar AS `Tab位置`,
    concat(toString(properties.$os), ' · ', toString(properties.$browser)) AS `平台`,
    properties.input_method AS `操作方式`,
    count() AS `尝试`,
    countIf(properties.outcome = 'switch') AS `切换`,
    countIf(properties.outcome = 'reselect') AS `重选`,
    countIf(properties.outcome = 'blocked') AS `受阻`,
    countIf(properties.outcome = 'cancelled') AS `取消`,
    round(quantileIf(0.5)(toInt(properties.interval_ms), properties.interval_ms IS NOT NULL)) AS `间隔中位毫秒`
FROM events
WHERE {filters} AND event = 'tab_interaction'
GROUP BY `来源`, `Tab位置`, `平台`, `操作方式`
ORDER BY `尝试` DESC
LIMIT 500
