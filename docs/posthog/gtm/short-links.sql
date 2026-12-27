SELECT
    concat('/', code) AS `短链`,
    channel AS `分发渠道`,
    uniqExact(visitor) AS `访客`,
    uniqExactIf(visitor, reports > 0) AS `生成个人报告的访客`,
    round(100 * uniqExactIf(visitor, reports > 0) / uniqExact(visitor), 1) AS `报告转化率％`,
    sum(reports) AS `个人报告数`,
    uniqExactIf(visitor, intents > 0) AS `尝试导出的访客`,
    uniqExactIf(visitor, exports > 0) AS `下载或系统分享返回的访客`,
    count() AS `打开次数`,
    countIf(referral NOT IN ('direct', 'other', 'poster') AND referral != channel) AS `其他已知来源打开次数`,
    countIf(referral IN ('direct', 'other')) AS `来源不明打开次数`
FROM (
    SELECT
        properties.link_code AS code,
        properties.link_channel AS channel,
        properties.ref AS referral,
        distinct_id AS visitor,
        properties.page_id AS page,
        countIf(event = 'report_ready' AND properties.source IN ('apple-music', 'local')) AS reports,
        countIf(event = 'poster_intent' AND properties.source IN ('apple-music', 'local')) AS intents,
        countIf(event = 'poster_result' AND properties.source IN ('apple-music', 'local')
            AND properties.outcome IN ('download', 'web-share')) AS exports
    FROM events
    WHERE {filters}
        AND event IN ('page_view', 'report_ready', 'poster_intent', 'poster_result')
        AND properties.visitor_scope = 'browser' AND properties.page_id IS NOT NULL
        AND properties.link_code IS NOT NULL AND properties.link_channel IS NOT NULL
        AND coalesce(properties.utm_content, '') != 'smoke'
    GROUP BY code, channel, referral, visitor, page
    HAVING countIf(event = 'page_view') > 0
)
GROUP BY code, channel
ORDER BY `生成个人报告的访客` DESC, `访客` DESC, code
