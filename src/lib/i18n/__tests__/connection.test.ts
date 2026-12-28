import { expect, it } from 'vitest';
import { AppleAuthError, musicKitFailure } from '../../api/auth-failure';
import { connectionCopy } from '../../connection-copy';
import { authReasons, authStages } from '../../metric-fields';
import { CONNECTION_MESSAGES } from '../connection';
import { LOCALE_LIST, registerConnectionMessages, t } from '../index';

registerConnectionMessages(CONNECTION_MESSAGES);

it.each(LOCALE_LIST)('localizes every connection failure without loading report copy in $value', ({ value }) => {
  for (const stage of authStages) {
    for (const reason of authReasons) {
      const error = new AppleAuthError(stage, reason);
      const copy = connectionCopy(musicKitFailure(error), error.failure);
      for (const key of [copy.title, copy.line, copy.help]) {
        if (!key) continue;
        const text = t(key, undefined, value);
        expect(text.trim()).not.toEqual('');
        expect(text).not.toMatch(/^edge\.|[{}]/);
      }
      if (reason !== 'unavailable') expect(copy.help).toBeUndefined();
    }
  }
  const messages = CONNECTION_MESSAGES[value];
  expect(messages['edge.subscriptionHelp']).toContain('Apple');
  expect(t('edge.authUnavailable', undefined, value)).not.toEqual(messages['edge.serviceBusy']);
  expect(messages['edge.sessionHint']).not.toEqual(messages['edge.accessHint']);
  expect(messages['edge.closedHint']).not.toEqual(t('edge.authCancelled', undefined, value));
});
