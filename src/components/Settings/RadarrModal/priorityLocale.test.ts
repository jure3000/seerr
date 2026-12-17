import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FormattedMessage, IntlProvider } from 'react-intl';

const prefix = 'components.Settings.RadarrModal.';
const defaults = {
  requestPriority: 'Request Priority',
  unspecified: 'Unspecified',
  primary: 'Primary',
  secondary: 'Secondary',
  priorityHelp: 'Only relevant when multiple Radarr instances are configured.',
  priorityConflict:
    'Use a unique priority on a default server. Clear any conflicting priority first.',
};

for (const locale of ['en', 'de'] as const) {
  it(`renders priority messages from the real ${locale} catalogue`, () => {
    const catalogue: Record<string, string> = JSON.parse(
      readFileSync(`src/i18n/locale/${locale}.json`, 'utf8')
    );
    for (const [key, defaultMessage] of Object.entries(defaults)) {
      const id = prefix + key;
      assert.ok(catalogue[id], `${locale} is missing ${id}`);
      if (locale === 'de') assert.notEqual(catalogue[id], defaultMessage);
      else assert.equal(catalogue[id], defaultMessage);
      const html = renderToStaticMarkup(
        React.createElement(
          IntlProvider,
          { locale, messages: catalogue },
          React.createElement(FormattedMessage, { id, defaultMessage })
        )
      );
      assert.equal(html, catalogue[id]);
    }
  });
}

it('connects the selector and helper to the same message namespace', () => {
  const source = readFileSync(
    'src/components/Settings/RadarrModal/index.tsx',
    'utf8'
  );
  assert.match(source, /defineMessages\('components\.Settings\.RadarrModal'/);
  assert.match(source, /formatMessage\(messages\.requestPriority\)/);
  assert.match(source, /\['unspecified', 'primary', 'secondary'\]/);
  assert.match(source, /formatMessage\(messages\[role\]\)/);
  assert.match(source, /formatMessage\(messages\.priorityHelp\)/);
  assert.match(source, /formatMessage\(messages\.priorityConflict\)/);
});
