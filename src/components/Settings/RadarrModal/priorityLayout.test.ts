import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

it('places the priority helper inside its label using the native layout', () => {
  const source = readFileSync(
    'src/components/Settings/RadarrModal/index.tsx',
    'utf8'
  );
  assert.match(
    source,
    /<label htmlFor="requestPriority" className="text-label">\s*\{intl\.formatMessage\(messages\.requestPriority\)\}\s*<span id="priorityHelp" className="label-tip">\s*\{intl\.formatMessage\(messages\.priorityHelp\)\}\s*<\/span>\s*<\/label>/
  );
});

it('invalidates cached Radarr service details on save and delete even without subscribers', () => {
  const source = readFileSync(
    'src/components/Settings/SettingsServices.tsx',
    'utf8'
  );
  assert.equal(
    (
      source.match(
        /mutate\('\/api\/v1\/service\/radarr', undefined, \{ revalidate: true \}\)/g
      ) ?? []
    ).length,
    2
  );
});

it('refreshes collection eligibility after request or blocklist changes', () => {
  const source = readFileSync('src/components/TitleCard/index.tsx', 'utf8');
  assert.match(
    source,
    /setCurrentStatus\(MediaStatus\.BLOCKLISTED\);\s*if \(priority && mediaType === 'collection'\) refreshCollection\(\);/
  );
  assert.match(
    source,
    /axios\.delete\(`\/api\/v1\/blocklist\/collection\/\$\{id\}`\);\s*if \(priority && res\.status === 204\) refreshCollection\(\);/
  );
  assert.match(
    source,
    /if \(requestPriorityMode && mediaType === 'collection'\)\s*mutate\(`\/api\/v1\/collection\/\$\{id\}`\);/
  );
});
