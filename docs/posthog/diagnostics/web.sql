SELECT
    if(properties.page_id IS NULL, '旧版', '标准事件版') AS `采集版本`,
    properties.$device_type AS `设备`,
    countIf(event = 'page_view') AS `自定义PV`,
    countIf(event = '$pageview') AS `原生PV`,
    countIf(event = '$pageleave') AS `离开页面`,
    uniqExactIf(properties.page_id, event = '$web_vitals') AS `有性能样本的页面`,
    round(quantile(0.75)(toFloat(properties.$web_vitals_LCP_value)), 0) AS `LCP毫秒P75`,
    round(quantile(0.75)(toFloat(properties.$web_vitals_INP_value)), 0) AS `INP毫秒P75`,
    round(quantile(0.75)(toFloat(properties.$web_vitals_CLS_value)), 3) AS `CLS P75`
FROM events
WHERE {filters} AND event IN ('page_view', '$pageview', '$pageleave', '$web_vitals')
GROUP BY 1, 2
ORDER BY `自定义PV` DESC
LIMIT 100
