SELECT
    intent AS `操作意图`,
    surface AS `入口`,
    if(intent = '旧版未知', NULL, countIf(requested > 0)) AS `发起`,
    countIf(outcome = 'web-share') AS `系统分享返回`,
    countIf(outcome = 'download') AS `发起下载`,
    if(intent = '旧版未知', NULL, countIf(outcome = 'preview')) AS `显示预览`,
    if(intent = '旧版未知', NULL, countIf(outcome = 'cancelled')) AS `取消`,
    countIf(outcome = 'failed') AS `失败`,
    if(intent = '旧版未知', NULL, countIf(requested > 0 AND completed = 0)) AS `未见结果`
FROM (
    SELECT
        coalesce(properties.export_id, toString(uuid)) AS operation,
        coalesce(properties.intent, '旧版未知') AS intent,
        coalesce(properties.surface, '—') AS surface,
        countIf(event = 'poster_intent') AS requested,
        countIf(event != 'poster_intent') AS completed,
        argMaxIf(multiIf(
            event = 'poster_share', 'web-share',
            event = 'poster_save', 'download',
            event = 'poster_export_error', 'failed',
            properties.outcome
        ), timestamp, event != 'poster_intent') AS outcome
    FROM events
    WHERE {filters} AND (
        event IN ('poster_intent', 'poster_result')
        OR (properties.page_id IS NULL AND event IN ('poster_save', 'poster_share', 'poster_export_error'))
    )
    GROUP BY operation, intent, surface
)
GROUP BY intent, surface
ORDER BY `发起` DESC, `系统分享返回` DESC
LIMIT 100
