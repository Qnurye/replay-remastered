import type { Touch } from '../../src/lib/attribution';
import type { BrowserCounter } from '../../src/lib/counter-schema';
import type { Interaction } from '../../src/lib/interaction-schema';
import { SITE_ORIGIN } from '../../src/lib/season';

const origin = new URL(SITE_ORIGIN);

function attribution(touch: Touch | undefined, prefix: 'first' | 'last') {
  if (!touch) return {};
  return Object.fromEntries(Object.entries(touch).map(([key, value]) => [prefix + '_' + key, value]));
}

export function webProperties(counter: BrowserCounter, country: string) {
  const { page_kind, page_id, referrer_domain } = counter;
  const kind = page_kind ?? (counter.event === 'page_view'
    ? counter.entry === 'demo' ? counter.demo_variant : counter.entry : 'home');
  const url = new URL('/', origin);
  if (kind !== 'home' && kind !== 'poster') url.searchParams.set('demo', kind);
  const direct = counter.ref === 'direct' ? '$direct' : undefined;
  return {
    $host: origin.host,
    $current_url: url.href,
    $pathname: url.pathname,
    $window_id: page_id,
    $pageview_id: page_id,
    $referrer: referrer_domain ? 'https://' + referrer_domain + '/' : direct,
    $referring_domain: referrer_domain ?? direct,
    $geoip_country_code: country === 'XX' ? undefined : country,
    ...attribution(counter.first_touch, 'first'),
    ...attribution(counter.last_touch, 'last'),
  };
}

function elementChain(tag: string, control: string, position = 0) {
  return tag + ':attr__data-attr="' + control + '"nth-child="' + position + '"nth-of-type="0"';
}

export function clickProperties(action: Interaction) {
  if (action.event === 'tab_interaction' && action.input_method !== 'drag' && action.outcome !== 'cancelled') {
    return {
      $event_type: 'click', $elements_chain: elementChain('button', 'tab-bar'),
      control: 'tab-bar', tab_bar: action.tab_bar,
    };
  }
  if (action.event !== 'ui_action') return;
  const { control, element_kind, position } = action;
  const tag = element_kind === 'a' || element_kind === 'button' || element_kind === 'summary' ? element_kind : 'div';
  return { $event_type: 'click', $elements_chain: elementChain(tag, control, position), control, element_kind, position };
}

export function vitalProperties(vitals: Extract<BrowserCounter, { event: 'web_vitals' }>['vitals']) {
  return Object.fromEntries(Object.entries(vitals).map(([key, value]) => ['$web_vitals_' + key + '_value', value]));
}
