SELECT
    channel, short_link, visitors, page_views,
    arrayStringConcat(arrayMap(
        (label, hits) -> concat(label, ' × ', toString(hits)), sources.1, sources.2
    ), ' / ') AS source_detail,
    campaign, content_tag, demos, demo_ends, connects, apple_reports, local_reports,
    poster_reached, downloads, legacy_panel_returns, save_intents, share_intents, share_panel_returns
FROM (
    SELECT
        coalesce(properties.link_channel, properties.ref) AS channel,
        if(properties.link_code IS NULL, '—', concat('/', properties.link_code)) AS short_link,
        uniqExactIf(distinct_id, event = 'page_view' AND properties.visitor_scope = 'browser') AS visitors,
        countIf(event = 'page_view') AS page_views,
        sumMapIf(
            [multiIf(
                properties.ref_method IN ('utm', 'link'), concat(
                    if(properties.ref_method = 'utm', 'utm_source=', 'ref='), properties.ref,
                    if(properties.referrer_domain IS NULL, '', concat(' (', properties.referrer_domain, ')'))
                ),
                properties.referrer_domain IS NOT NULL, properties.referrer_domain,
                properties.ref_method = 'in-app', concat(properties.ref, ' App'),
                coalesce(properties.ref, 'unknown')
            )],
            [1],
            event = 'page_view'
        ) AS sources,
        properties.utm_campaign AS campaign,
        properties.utm_content AS content_tag,
        countIf(event = 'demo_start') AS demos,
        countIf(event = 'demo_end') AS demo_ends,
        countIf(event = 'connect_click') AS connects,
        countIf(event = 'report_ready' AND properties.source = 'apple-music') AS apple_reports,
        countIf(event = 'report_ready' AND properties.source = 'local') AS local_reports,
        countIf(event = 'report_end') AS poster_reached,
        countIf(event = 'poster_save') AS downloads,
        countIf(event = 'poster_share' AND properties.page_id IS NULL) AS legacy_panel_returns,
        if(countIf(properties.page_id IS NOT NULL) = 0, NULL, countIf(event = 'poster_intent' AND properties.intent = 'save')) AS save_intents,
        if(countIf(properties.page_id IS NOT NULL) = 0, NULL, countIf(event = 'poster_intent' AND properties.intent = 'share')) AS share_intents,
        if(countIf(properties.page_id IS NOT NULL) = 0, NULL, countIf(event = 'poster_result' AND properties.intent = 'share' AND properties.outcome = 'web-share')) AS share_panel_returns
    FROM events
    WHERE {filters}
        AND coalesce(properties.utm_content, '') != 'smoke'
        AND properties.visitor_scope IN ('browser', 'page')
        AND event IN ('page_view', 'demo_start', 'demo_end', 'connect_click', 'report_ready', 'report_end', 'poster_save', 'poster_share', 'poster_intent', 'poster_result')
    GROUP BY channel, short_link, campaign, content_tag
)
ORDER BY visitors DESC, apple_reports DESC, local_reports DESC, connects DESC
LIMIT 1000
