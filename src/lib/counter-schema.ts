import * as z from 'zod/mini';
import { referralDomains } from './attribution';
import { LOCALE_LIST } from './i18n/messages';
import { interactionBatch } from './interaction-schema';
import { reportScreens } from './interaction-fields';
import {
  apiFailures, apiGroups, appChunks, authCredentials, authMethods, authPageStates, authPrompts, authReasons, authRecoveries, authStages, authStatuses, authStatusSources,
  campaigns, channels, components, connectionFailures, contents, errorKinds, errorOrigins, exportStages, importFailures, issueTypes,
  mediums, referrals, reportActions, reportDurations, attributionMethods, connectionStages, connectionSteps,
  posterIntents, posterOutcomes,
} from './metric-fields';
import { sampleVariants } from './season';
import { linkCodes } from './short-links';

const identity = z.strictObject({
  visitor: z.uuidv4(), session: z.uuidv7(), scope: z.enum(['browser', 'page']),
});
const touch = {
  ref: z.enum(referrals),
  utm_source: z.optional(z.enum(channels)),
  utm_campaign: z.optional(z.enum(campaigns)),
  utm_medium: z.optional(z.enum(mediums)),
  utm_content: z.optional(z.enum(contents)),
};
const demo = z.enum(Object.values(sampleVariants));
const context = {
  ...touch,
  link_code: z.optional(z.enum(linkCodes)),
  ref_method: z.optional(z.enum(attributionMethods)),
  referrer_domain: z.optional(z.enum(referralDomains)),
  first_touch: z.optional(z.strictObject(touch)),
  last_touch: z.optional(z.strictObject(touch)),
  page_kind: z.optional(z.enum(['home', 'poster', ...Object.values(sampleVariants)])),
  page_id: z.optional(z.uuidv4()),
  locale: z.enum(LOCALE_LIST.map(item => item.value)),
  identity: z.optional(identity),
  ipad: z.optional(z.literal(true)),
  build: z.optional(z.string().check(z.regex(/^[a-f0-9]{12}$/))),
};
const browser = { ...context, identity, page_id: z.uuidv4() };
const source = z.enum(['local', 'apple-music']);
const duration = z.optional(z.int().check(z.gte(0), z.lte(3600000), z.multipleOf(50)));
const connection = {
  ...context,
  event: z.literal('connect_result'),
  attempt_id: z.optional(z.uuidv4()),
  demo_variant: z.optional(demo),
  auth_method: z.optional(z.enum(authMethods)),
  auth_activation: z.optional(z.boolean()),
  auth_page: z.optional(z.enum(authPageStates)),
  auth_status: z.optional(z.enum(authStatuses)),
  auth_status_source: z.optional(z.enum(authStatusSources)),
  auth_prompt: z.optional(z.enum(authPrompts)),
  auth_recovery: z.optional(z.enum(authRecoveries)),
  auth_token_retry: z.optional(z.literal(true)),
  auth_credential: z.optional(z.enum(authCredentials)),
  asset_resume: z.optional(z.literal(true)),
  render_resume: z.optional(z.literal(true)),
  authorized: z.optional(z.boolean()),
  retry_result: z.optional(z.enum(['succeeded', 'failed'])),
  report_ms: duration,
  auth_ms: duration,
  fetch_ms: duration,
  render_ms: duration,
};
const authFailure = {
  auth_stage: z.enum(authStages),
  auth_reason: z.enum(authReasons),
};
const connectionResult = z.union([
  z.strictObject({ ...connection, result: z.literal('success'), report_duration: z.enum(reportDurations) }),
  z.strictObject({ ...connection, result: z.enum(connectionFailures) }),
  z.strictObject({ ...connection, ...authFailure, result: z.enum(connectionFailures) }),
]).check(z.refine(item => item.auth_credential === undefined || item.auth_method === 'reauth'));
const position = z.int().check(z.gte(1), z.lte(9999999));
const diagnostics = {
  component: z.optional(z.enum(components)),
  error_kind: z.optional(z.enum(errorKinds)),
  error_origin: z.optional(z.enum(errorOrigins)),
  frames: z.optional(z.array(z.tuple([z.enum(appChunks), position, position])).check(z.minLength(1), z.maxLength(5))),
};
const file = {
  import_mode: z.enum(['standalone', 'enrich']),
  file_type: z.enum(['zip', 'csv', 'other']),
};
const elapsed = z.int().check(z.gte(0), z.lte(86400000));
const vitalMs = z.int().check(z.gte(0), z.lte(600000));
const vitals = z.strictObject({
  FCP: z.optional(vitalMs), LCP: z.optional(vitalMs), INP: z.optional(vitalMs), TTFB: z.optional(vitalMs),
  CLS: z.optional(z.number().check(z.gte(0), z.lte(100))),
}).check(z.refine(values => Object.values(values).some(value => value !== undefined)));
const exportContext = {
  ...browser, source, intent: z.enum(posterIntents), export_id: z.uuidv4(),
  screen: z.enum(reportScreens), surface: z.enum(['chapter', 'final', 'preview']),
};
const chapter = z.int().check(z.gte(1), z.lte(reportScreens.length));

export const counterSchema = z.union([
  z.strictObject({ ...context, identity, ...interactionBatch }).check(z.refine(batch =>
    (!batch.page_id || batch.page_id === batch.page_instance)
    && batch.items.every((item, i, items) => item.elapsed_ms <= batch.sent_ms
      && (!i || (items[i - 1].seq < item.seq && items[i - 1].elapsed_ms <= item.elapsed_ms))),
  )),
  z.strictObject({ ...context, event: z.enum(reportActions), source }),
  z.strictObject({ ...context, event: z.literal('chapter_view'), chapter, source }),
  z.strictObject({ ...context, event: z.literal('chapter_view'), chapter, source: z.literal('demo'), demo_variant: demo }),
  z.strictObject({ ...context, event: z.literal('page_view'), entry: z.enum(['home', 'poster']) }),
  z.strictObject({ ...context, event: z.literal('page_view'), entry: z.literal('demo'), demo_variant: demo }),
  z.strictObject({ ...context, event: z.literal('landing_view') }),
  z.strictObject({ ...browser, event: z.literal('page_leave'), duration_ms: elapsed, visible_ms: elapsed,
    reason: z.enum(['pagehide', 'unmount']),
  }).check(z.refine(value => value.visible_ms <= value.duration_ms)),
  z.strictObject({ ...browser, event: z.literal('web_vitals'), vitals }),
  z.strictObject({ ...context, event: z.literal('demo_start'), demo_variant: z.optional(demo) }),
  z.strictObject({ ...context, event: z.literal('connect_click'), demo_variant: z.optional(demo), attempt_id: z.optional(z.uuidv4()) }),
  z.strictObject({ ...browser, event: z.literal('connect_progress'), attempt_id: z.uuidv4(),
    phase: z.enum(connectionStages), step: z.enum(connectionSteps), elapsed_ms: elapsed,
    trigger: z.enum(['click', 'resume', 'render-resume']), auth_method: z.optional(z.enum(authMethods)),
  }),
  z.strictObject({ ...exportContext, event: z.literal('poster_intent') }),
  z.strictObject({ ...exportContext, event: z.literal('poster_result'), outcome: z.enum(posterOutcomes) }),
  z.strictObject({ ...context, event: z.literal('demo_end'), demo_variant: demo }),
  connectionResult,
  z.strictObject({ ...context, ...file, event: z.enum(['import_start', 'import_success']) }),
  z.strictObject({ ...context, ...file, event: z.literal('import_error'), reason: z.enum(importFailures) }),
  z.strictObject({ ...context, event: z.literal('api_error'), status: z.enum(apiFailures), attempt_id: z.optional(z.uuidv4()),
    api_group: z.enum(apiGroups), impact: z.enum(['blocking', 'degraded', 'recovered']) }),
  z.strictObject({ ...context, ...diagnostics, event: z.literal('client_error'), issue: z.enum(issueTypes) }),
  z.strictObject({ ...context, ...diagnostics, ...authFailure, event: z.literal('client_error'), issue: z.literal('musickit-init') }),
  z.strictObject({ ...context, ...diagnostics, event: z.literal('poster_export_error'), source, stage: z.enum(exportStages) }),
  z.strictObject({ ...context, event: z.enum(['import_start', 'import_error']) }),
  z.strictObject({ ...context, event: z.literal('api_error'), status: z.enum(apiFailures) }),
]);

export type BrowserCounter = z.infer<typeof counterSchema>;
type WithoutContext<T> = T extends unknown ? Omit<T, keyof typeof context> : never;
export type Metric = WithoutContext<BrowserCounter>;
