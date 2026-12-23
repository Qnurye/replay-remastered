SELECT
    version AS `采集版本`,
    count() AS `有交互的页面`,
    countIf(gaps > 0) AS `序号断档页面`,
    sum(gaps) AS `中间缺失序号`,
    sum(repeats) AS `重复序号`,
    if(version = '旧版', NULL, sum(unmarked)) AS `未标记控件点击`
FROM (
    SELECT
        if(properties.page_id IS NULL, '旧版', '标准事件版') AS version,
        properties.page_instance AS instance,
        max(toInt(properties.seq)) - min(toInt(properties.seq)) + 1 - uniqExact(properties.seq) AS gaps,
        count() - uniqExact(properties.seq) AS repeats,
        countIf(event = 'ui_action' AND properties.control = 'unmarked') AS unmarked
    FROM events
    WHERE {filters} AND properties.page_instance IS NOT NULL AND properties.seq IS NOT NULL
    GROUP BY version, instance
)
GROUP BY version
ORDER BY version
LIMIT 10
