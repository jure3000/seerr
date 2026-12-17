import assert from 'node:assert/strict';
import { it } from 'node:test';
import { moviePriority, validPriorities } from './moviePriority';

const hd = { isDefault: true, is4k: false };
const primary = { ...hd, is4k: true, requestPriority: 'primary' } as const;
const secondary = { ...hd, requestPriority: 'secondary' } as const;
it('requires multiple servers and an explicit default primary', () => {
  for (const servers of [
    [],
    [primary],
    [hd, { ...hd, is4k: true }],
    [secondary, { ...hd, is4k: true }],
  ])
    assert.equal(moviePriority(servers), null);
  assert.deepEqual(moviePriority([hd, primary]), {
    primary: '4k',
    secondary: null,
  });
});
it('projects only resolution names in either order', () => {
  const privateServer = { ...primary, hostname: 'example.invalid' };
  assert.deepEqual(moviePriority([secondary, privateServer]), {
    primary: '4k',
    secondary: 'standard',
  });
  assert.deepEqual(
    moviePriority([
      { ...primary, is4k: false },
      { ...secondary, is4k: true },
    ]),
    { primary: 'standard', secondary: '4k' }
  );
});
it('rejects duplicate roles, conflicting defaults, unknown roles and nondefaults', () => {
  for (const servers of [
    [primary, { ...primary, is4k: false }],
    [primary, { ...secondary, is4k: true }],
    [primary, { ...secondary, isDefault: false }],
    [hd, { ...primary, requestPriority: 'other' }],
    [secondary, { ...secondary, is4k: true }],
  ]) {
    assert.equal(validPriorities(servers), false);
    assert.equal(moviePriority(servers), null);
  }
});
