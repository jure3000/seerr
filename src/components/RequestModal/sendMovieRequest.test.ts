import { MediaRequestStatus } from '@server/constants/media';
import axios from 'axios';
import assert from 'node:assert/strict';
import { it } from 'node:test';
// The server-side test runner only resolves @server paths.
// eslint-disable-next-line no-relative-import-paths/no-relative-import-paths
import { getMovieRequestActions } from '../../utils/movieRequestActions';
import { sendMovieRequest } from './sendMovieRequest';

it('posts quick or explicit resolution exactly once with the selected overrides', async (t) => {
  const post = t.mock.method(axios, 'post', async () => ({
    data: { status: MediaRequestStatus.PENDING },
  }));
  for (const primary of ['4k', 'standard'] as const) {
    const [quick, alternate] = getMovieRequestActions(
      primary,
      () => true,
      true
    );
    for (const resolution of [quick, alternate]) {
      await sendMovieRequest(100, resolution === '4k', {
        server: 5,
        profile: 7,
        folder: '/movies',
        tags: [9],
        ignoreQuota: false,
      });
    }
  }
  assert.deepEqual(
    post.mock.calls.map((call) => call.arguments),
    [true, false, false, true].map((is4k) => [
      '/api/v1/request',
      {
        mediaId: 100,
        mediaType: 'movie',
        is4k,
        serverId: 5,
        profileId: 7,
        rootFolder: '/movies',
        tags: [9],
        userId: undefined,
        ignoreQuota: false,
      },
    ])
  );
});

it('does not retry or select another resolution on failure', async (t) => {
  const post = t.mock.method(axios, 'post', async () => {
    throw new Error('unavailable');
  });
  await assert.rejects(sendMovieRequest(100, true, null), /unavailable/);
  assert.equal(post.mock.callCount(), 1);
});
