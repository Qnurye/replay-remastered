SELECT
    event AS signal,
    multiIf(event = 'api_error', properties.api_group, event = 'connect_result', properties.auth_method, event = 'import_error', properties.file_type, properties.component) AS stage,
    multiIf(event = 'api_error', properties.status, event = 'connect_result', properties.result, event = 'import_error', properties.reason, properties.issue) AS cause,
    coalesce(properties.impact, properties.error_kind, properties.retry_result, properties.import_mode) AS detail,
    properties.error_origin AS error_origin,
    properties.auth_stage AS auth_stage,
    properties.auth_reason AS auth_reason,
    properties.auth_activation AS auth_activation,
    properties.auth_page AS auth_page,
    properties.auth_status AS auth_status,
    properties.auth_status_source AS auth_status_source,
    properties.auth_prompt AS auth_prompt,
    properties.auth_credential AS auth_credential,
    properties.asset_resume AS asset_resume,
    properties.$device_type AS device_type,
    properties.$browser AS browser,
    properties.build AS build,
    uniqExactIf(distinct_id, properties.visitor_scope = 'browser') AS visitors,
    count() AS occurrences
FROM events
WHERE {filters}
    AND properties.visitor_scope IN ('browser', 'page')
    AND (event IN ('api_error', 'import_error', '$exception') OR (event = 'connect_result' AND properties.result != 'success'))
GROUP BY signal, stage, cause, detail, error_origin, auth_stage, auth_reason, auth_activation, auth_page, auth_status, auth_status_source, auth_prompt, auth_credential, asset_resume, device_type, browser, build
ORDER BY occurrences DESC
LIMIT 500
