SELECT
    properties.ref AS `本次来源`,
    coalesce(properties.ref_method, '旧版未记录') AS `判定依据`,
    coalesce(properties.referrer_domain, '—') AS `已知来源域`,
    coalesce(properties.first_ref, '—') AS `首次来源`,
    coalesce(properties.last_ref, '—') AS `最近已知来源`,
    uniqExactIf(distinct_id, properties.visitor_scope = 'browser') AS `访客`,
    count() AS `浏览量`
FROM events
WHERE {filters} AND event = 'page_view'
GROUP BY 1, 2, 3, 4, 5
ORDER BY `浏览量` DESC
LIMIT 1000
