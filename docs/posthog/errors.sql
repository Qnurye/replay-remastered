SELECT
    event AS signal,
    multiIf(event = 'api_error', properties.api_group, event = 'connect_result', properties.auth_method, event = 'import_error', properties.file_type, properties.component) AS stage,
    multiIf(event = 'api_error', properties.status, event = 'connect_result', properties.result, event = 'import_error', properties.reason, properties.issue) AS cause,
    coalesce(properties.impact, properties.error_kind, properties.retry_result, properties.import_mode) AS detail,
    properties.auth_stage AS auth_stage,
    properties.auth_reason AS auth_reason,
    properties.auth_activation AS auth_activation,
    properties.auth_page AS auth_page,
    properties.$device_type AS device_type,
    properties.$browser AS browser,
    properties.build AS build,
    uniqExactIf(distinct_id, properties.visitor_scope = 'browser') AS visitors,
    count() AS occurrences
FROM events
WHERE {filters}
    AND properties.visitor_scope IN ('browser', 'page')
    AND (event IN ('api_error', 'import_error', '$exception') OR (event = 'connect_result' AND properties.result != 'success'))
GROUP BY signal, stage, cause, detail, auth_stage, auth_reason, auth_activation, auth_page, device_type, browser, build
ORDER BY occurrences DESC
LIMIT 500
