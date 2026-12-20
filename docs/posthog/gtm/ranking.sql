SELECT
    concat(traffic, ' · ', multiIf(
        section = 'color-ribbon', '唱片架', section = 'top-song', '年度第一',
        section = 'top-songs', '前十时长', section = 'artists-albums', '专辑重合',
        section = 'release-era', '音乐年龄', section = 'new-vs-old', '新旧跨度',
        section = 'composers', '作曲人', section = 'genre-map', '音乐流派',
        section = 'year-pulse', '年度轨迹', section = 'identity', '听歌画像',
        section = 'share-poster', '分享海报', toString(section)
    )) AS `章节`,
    round(avg(active) / 1000, 2) AS `平均活跃秒`
FROM (
    SELECT
        multiIf(
            properties.utm_content = 'smoke', '验收',
            properties.source = 'demo', concat('示例·', toString(properties.demo_variant)),
            properties.source = 'apple-music', 'Apple Music',
            properties.source = 'local', '本机导入', '站点'
        ) AS traffic,
        properties.screen AS section,
        properties.page_instance AS page_id,
        properties.view_no AS visit_no,
        sumIf(toInt(properties.active_ms), event = 'screen_dwell') AS active
    FROM events
    WHERE {filters} AND event IN ('screen_view', 'screen_dwell')
        AND properties.report_no IS NOT NULL AND properties.parent_screen IS NULL
    GROUP BY traffic, section, page_id, visit_no
    HAVING countIf(event = 'screen_view') > 0 AND countIf(event = 'screen_dwell') > 0
)
GROUP BY traffic, section
ORDER BY `平均活跃秒` DESC
LIMIT 10
