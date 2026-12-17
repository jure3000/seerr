import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import vm from 'node:vm';
import { mutate } from 'swr';
import { cache } from 'swr/_internal';
import ts from 'typescript';

const priorityKey = '/api/v1/service/movie-request-priority';
const serviceKey = '/api/v1/service/radarr';

it('clears both unsubscribed caches on Radarr save and delete', async () => {
  const source = ts.createSourceFile(
    'settings.tsx',
    readFileSync('src/components/Settings/SettingsServices.tsx', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const relevant: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source) === 'mutate' &&
      ["'/api/v1/service/radarr'", 'priorityKey'].includes(
        node.arguments[0]?.getText(source)
      )
    )
      relevant.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.equal(relevant.length, 4);
  for (let i = 0; i < relevant.length; i += 2) {
    await mutate(
      priorityKey,
      { movieRequestPriority: { primary: 'standard' } },
      false
    );
    await mutate(serviceKey, [{ isDefault: true }], false);
    for (const call of relevant.slice(i, i + 2)) {
      await vm.runInNewContext(call.getText(source), { mutate, priorityKey });
    }
    assert.equal(cache.get(serviceKey)?.data, undefined);
    assert.equal(cache.get(priorityKey)?.data, undefined);
  }
});
