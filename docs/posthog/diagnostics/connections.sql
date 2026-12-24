SELECT
    unit AS `统计单位`,
    origin AS `触发`,
    phase AS `最后阶段`,
    count() AS `总数`,
    countIf(success > 0) AS `成功`,
    countIf(finished > 0 AND success = 0) AS `其他结果`,
    countIf(finished = 0 AND last_seen < now() - INTERVAL 30 MINUTE) AS `超30分钟未见结果`,
    countIf(finished = 0 AND last_seen >= now() - INTERVAL 30 MINUTE) AS `未满30分钟`,
    if(unit = '旧版会话', NULL, countIf(finished = 0 AND away > 0)) AS `未见结果且曾离开前台`,
    if(unit = '旧版会话', NULL, countIf(stall > 0)) AS `单阶段等待15秒`
FROM (
    SELECT
        if(properties.attempt_id IS NULL, '旧版会话', '连接尝试') AS unit,
        coalesce(properties.attempt_id, properties.$session_id) AS attempt,
        if(countIf(event = 'connect_click' OR properties.trigger = 'click') > 0, '点击', '恢复') AS origin,
        if(countIf(event = 'connect_progress') = 0, '—',
            argMaxIf(properties.phase, timestamp, event = 'connect_progress')) AS phase,
        countIf(event = 'connect_result') AS finished,
        countIf(event = 'connect_result' AND properties.result = 'success') AS success,
        countIf(event = 'connect_progress' AND properties.step IN ('hidden', 'blur', 'pagehide')) AS away,
        countIf(event = 'connect_progress' AND properties.step = 'pending') AS stall,
        max(timestamp) AS last_seen
    FROM events
    WHERE {filters} AND event IN ('connect_click', 'connect_progress', 'connect_result')
        AND properties.$session_id IS NOT NULL
    GROUP BY unit, attempt
    HAVING countIf(event = 'connect_click' OR (event = 'connect_progress' AND properties.step = 'start')) > 0
)
GROUP BY unit, origin, phase
ORDER BY unit, `总数` DESC
LIMIT 100
