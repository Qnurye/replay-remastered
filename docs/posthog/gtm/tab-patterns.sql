SELECT
    concat(traffic, ' · ', multiIf(bar = 'release-era', '音乐年龄', bar = 'composers', '作曲人', bar = 'year-pulse', '月度回顾', '分享海报')) AS `位置`,
    countIf(switches = 0) AS `未切换`,
    countIf(switches = 1) AS `切一次`,
    countIf(switches >= 2 AND returns = 0) AS `多次切换未快速返回`,
    countIf(returns = 1) AS `快速切回一次`,
    countIf(returns >= 2) AS `反复切回`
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
        countIf(event = 'tab_interaction' AND properties.outcome = 'switch') AS switches,
        countIf(event = 'tab_interaction' AND properties.backtrack = true) AS returns
    FROM events
    WHERE {filters} AND event IN ('tab_exposure', 'tab_interaction')
    GROUP BY traffic, bar, page_id, visit_no
    HAVING countIf(event = 'tab_exposure') > 0
)
GROUP BY traffic, bar
ORDER BY count() DESC
LIMIT 50
