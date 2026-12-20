SELECT
    traffic AS `来源`,
    profile AS `听歌画像`,
    section AS `章节`,
    count() AS `包含本章`,
    countIf(visits > 0) AS `已到达`,
    round(100 * countIf(visits > 0) / count(), 1) AS `到达率％`,
    countIf(visits > 1) AS `有回看`,
    round(100 * countIf(visits > 1) / nullIf(countIf(visits > 0), 0), 1) AS `回看率％`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.listener_type AS profile,
        properties.page_instance AS page_id,
        properties.report_no AS report_id,
        arrayJoin(if(event = 'report_exposure',
            JSONExtract(toString(properties.available_screens), 'Array(String)'),
            [toString(properties.screen)]
        )) AS section,
        countIf(event = 'screen_view') AS visits
    FROM events
    WHERE {filters} AND event IN ('report_exposure', 'screen_view')
        AND properties.report_no IS NOT NULL AND properties.parent_screen IS NULL
    GROUP BY traffic, profile, page_id, report_id, section
    HAVING countIf(event = 'report_exposure') > 0
)
GROUP BY traffic, profile, section
ORDER BY `包含本章` DESC, traffic, profile, `到达率％` DESC
LIMIT 1000
