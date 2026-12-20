SELECT
    traffic AS `来源`,
    channel AS `渠道`,
    campaign AS `活动`,
    creative AS `素材`,
    count() AS `报告数`,
    round(100 * avg(reached / offered), 1) AS `平均阅读深度％`,
    countIf(switched > 0) AS `切换Tab`,
    countIf(poster > 0) AS `到达海报`,
    countIf(intent > 0) AS `海报意图`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.ref AS channel,
        coalesce(properties.utm_campaign, '—') AS campaign,
        coalesce(properties.utm_content, '—') AS creative,
        properties.page_instance AS page_id,
        properties.report_no AS report_id,
        maxIf(length(JSONExtract(toString(properties.available_screens), 'Array(String)')), event = 'report_exposure') AS offered,
        uniqExactIf(properties.screen, event = 'screen_view') AS reached,
        countIf(event = 'tab_interaction' AND properties.outcome = 'switch') AS switched,
        countIf(event = 'screen_view' AND properties.screen = 'share-poster') AS poster,
        countIf(event = 'ui_action' AND properties.control IN ('poster-save', 'poster-share', 'poster-connect')) AS intent
    FROM events
    WHERE {filters} AND event IN ('report_exposure', 'screen_view', 'tab_interaction', 'ui_action')
        AND properties.report_no IS NOT NULL AND properties.parent_screen IS NULL
    GROUP BY traffic, channel, campaign, creative, page_id, report_id
    HAVING offered > 0
)
GROUP BY traffic, channel, campaign, creative
ORDER BY `报告数` DESC, `平均阅读深度％` DESC
LIMIT 500
