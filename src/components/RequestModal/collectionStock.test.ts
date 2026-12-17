import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const path = 'src/components/RequestModal/CollectionRequestModal.tsx';
const stock = execFileSync('git', ['show', `v3.5.2:${path}`], {
  encoding: 'utf8',
});

const callback = (text: string, name: string) => {
  const source = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  let found: ts.Node | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === name &&
      node.initializer
    ) {
      found = ts.isCallExpression(node.initializer)
        ? node.initializer.arguments[0]
        : node.initializer;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(found, `missing ${name}`);
  return found.getText(source);
};

it('keeps stock collection eligibility for inactive priority and shares the active resolver', () => {
  const file = 'src/components/CollectionDetails/index.tsx';
  const current = readFileSync(file, 'utf8');
  const baseline = execFileSync('git', ['show', `v3.5.2:${file}`], {
    encoding: 'utf8',
  });
  for (const name of ['hasRequestable', 'hasRequestable4k']) {
    assert.equal(callback(current, name), callback(baseline, name), name);
  }
  assert.match(current, /getCollectionRequestActions\(/);
  assert.match(current, /priority\.availableResolutions/);
  assert.match(current, /: hasRequestable;/);
  assert.match(current, /: hasRequestable4k;/);
  const poster = readFileSync('src/components/TitleCard/index.tsx', 'utf8');
  assert.match(poster, /getCollectionRequestActions\(/);
  assert.match(poster, /priority\.availableResolutions/);
  assert.match(current, /showResolution=\{requestPriorityMode\}/);
  assert.match(poster, /showResolution=\{requestPriorityMode\}/);
  assert.match(current, /setRequestPriorityMode\(!!priorityActions\)/);
  assert.match(current, /setIs4k\(firstIs4k\)/);
  assert.match(current, /setIs4k\(!firstIs4k\)/);
  assert.match(readFileSync(path, 'utf8'), /Request Collection \(Standard\)/);
});

it('retains the stock collection route and related-media backend', () => {
  for (const file of [
    'server/routes/collection.ts',
    'server/entity/Media.ts',
  ]) {
    assert.equal(
      readFileSync(file, 'utf8'),
      execFileSync('git', ['show', `v3.5.2:${file}`], { encoding: 'utf8' }),
      file
    );
  }
});

it('retains stock collection eligibility and submission callback', () => {
  const current = readFileSync(path, 'utf8');
  for (const name of ['getAllRequestedParts', 'sendRequest']) {
    assert.equal(callback(current, name), callback(stock, name), name);
  }
});

it('matches stock partial failure: error immediately, no alternate or automatic retry', async () => {
  const current = readFileSync(path, 'utf8');
  const execute = async (text: string) => {
    const js = ts.transpileModule(`(${callback(text, 'sendRequest')})`, {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2020,
      },
    }).outputText;
    const calls: { mediaId: number; is4k: boolean }[] = [];
    const feedback: string[] = [];
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fn = vm.runInNewContext(js, {
      setIsUpdating: (updating: boolean) =>
        feedback.push(`updating:${updating}`),
      requestOverrides: null,
      data: { parts: [{ id: 1 }, { id: 2 }], name: 'fixture' },
      selectedParts: [1, 2],
      is4k: true,
      axios: {
        post: async (
          _url: string,
          body: { mediaId: number; is4k: boolean }
        ) => {
          calls.push(body);
          if (body.mediaId === 1) throw new Error('partial failure');
          await delayed;
        },
      },
      addToast: (_message: unknown, options: { appearance: string }) =>
        feedback.push(options.appearance),
      intl: { formatMessage: () => 'error' },
      messages: { requesterror: 'error' },
      onComplete: () => feedback.push('complete'),
      mutate: () => {},
    }) as () => Promise<void>;
    await fn();
    release();
    return {
      calls: calls.map(({ mediaId, is4k }) => [mediaId, is4k]),
      feedback,
    };
  };
  const expected = await execute(stock);
  assert.deepEqual(expected, {
    calls: [
      [1, true],
      [2, true],
    ],
    feedback: ['updating:true', 'error', 'updating:false'],
  });
  assert.deepEqual(await execute(current), expected);
});
