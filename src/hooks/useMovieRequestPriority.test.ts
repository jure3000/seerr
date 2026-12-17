import type { ServiceCommonServer } from '@server/interfaces/api/serviceInterfaces';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { parseMoviePriority } from './useMovieRequestPriority';

const server = (is4k: boolean): ServiceCommonServer => ({
  id: Number(is4k),
  name: 'synthetic',
  is4k,
  isDefault: true,
  activeProfileId: 1,
  activeDirectory: '/synthetic',
  activeTags: [],
});

it('fails closed on absent, malformed and stale preference responses', () => {
  const servers = [server(true), server(false)];
  for (const response of [
    undefined,
    {},
    { movieRequestPriority: null },
    { movieRequestPriority: { primary: 'hd', secondary: '4k' } },
    { movieRequestPriority: { primary: '4k', secondary: 'hd' } },
    { movieRequestPriority: { primary: '4k', secondary: '4k' } },
    { movieRequestPriority: { primary: '4k' } },
  ])
    assert.equal(parseMoviePriority(response, servers), null);
  assert.equal(
    parseMoviePriority(
      { movieRequestPriority: { primary: '4k', secondary: null } },
      undefined
    ),
    null
  );
  for (const invalid of [{}, [null], [{ isDefault: true, is4k: 'false' }]]) {
    assert.equal(
      parseMoviePriority(
        { movieRequestPriority: { primary: '4k', secondary: null } },
        invalid as unknown as ServiceCommonServer[]
      ),
      null
    );
  }
});

it('derives only configured default resolutions and never offers absent standard', () => {
  const value = { movieRequestPriority: { primary: '4k', secondary: null } };
  assert.deepEqual(
    parseMoviePriority(value, [
      server(true),
      { ...server(true), id: 2, isDefault: false },
    ]),
    {
      primary: '4k',
      secondary: null,
      availableResolutions: ['4k'],
    }
  );
  assert.deepEqual(parseMoviePriority(value, [server(true), server(false)]), {
    primary: '4k',
    secondary: null,
    availableResolutions: ['4k', 'standard'],
  });
});
