import { MediaRequestStatus, MediaStatus } from '@server/constants/media';
import axios from 'axios';
import assert from 'node:assert/strict';
import { it } from 'node:test';
// The server-side test runner only resolves @server paths.
// eslint-disable-next-line no-relative-import-paths/no-relative-import-paths
import { getMovieRequestActions } from '../../utils/movieRequestActions';
import {
  handlePriorityMovieRequest,
  sendMovieRequest,
} from './sendMovieRequest';

it('submits each primary and alternate action as the selected resolution', async (t) => {
  const post = t.mock.method(axios, 'post', async () => ({ data: {} }));
  for (const primary of ['4k', 'standard'] as const) {
    const [quick, alternate] = getMovieRequestActions(
      primary,
      () => true,
      true
    );
    for (const resolution of [quick, alternate]) {
      await sendMovieRequest(100, resolution === '4k', null);
    }
  }
  assert.deepEqual(
    post.mock.calls.map(
      (call) => (call.arguments[1] as { is4k: boolean }).is4k
    ),
    [true, false, false, true]
  );
});

it('posts exactly once with the selected resolution and overrides', async (t) => {
  const post = t.mock.method(axios, 'post', async () => ({ data: {} }));
  await sendMovieRequest(100, true, {
    server: 5,
    profile: 7,
    folder: '/movies',
    tags: [9],
    ignoreQuota: false,
  });
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments, [
    '/api/v1/request',
    {
      mediaId: 100,
      mediaType: 'movie',
      is4k: true,
      serverId: 5,
      profileId: 7,
      rootFolder: '/movies',
      tags: [9],
      userId: undefined,
      ignoreQuota: false,
    },
  ]);
});

for (const is4k of [false, true]) {
  for (const [status, expected, feedback, refresh] of [
    [MediaRequestStatus.PENDING, MediaStatus.PENDING, 'success', false],
    [MediaRequestStatus.APPROVED, MediaStatus.PROCESSING, 'success', false],
    [MediaRequestStatus.FAILED, MediaStatus.AVAILABLE, 'error', true],
    [MediaRequestStatus.COMPLETED, MediaStatus.AVAILABLE, 'success', true],
    [999, MediaStatus.AVAILABLE, 'error', true],
  ] as const) {
    it(`handles status ${status} for ${is4k ? '4K' : 'standard'}`, async () => {
      let submissions = 0;
      const refreshed: boolean[] = [];
      const updates: (MediaStatus | undefined)[] = [];
      const feedbacks: string[] = [];
      await handlePriorityMovieRequest({
        is4k,
        submit: async () => {
          submissions++;
          return { status };
        },
        refresh: async (resolution) => {
          refreshed.push(resolution);
          return MediaStatus.AVAILABLE;
        },
        complete: (value) => updates.push(value),
        feedback: (value) => feedbacks.push(value),
      });
      assert.equal(submissions, 1);
      assert.deepEqual(refreshed, refresh ? [is4k] : []);
      assert.deepEqual(updates, [expected]);
      assert.deepEqual(feedbacks, [feedback]);
    });
  }
}

for (const error of [
  new Error('network'),
  Object.assign(new Error('duplicate'), { response: { status: 409 } }),
]) {
  it(`does not retry after ${error.message}`, async () => {
    let submissions = 0;
    const updates: (MediaStatus | undefined)[] = [];
    const feedback: string[] = [];
    await handlePriorityMovieRequest({
      is4k: true,
      submit: async () => {
        submissions++;
        throw error;
      },
      refresh: async (is4k) => {
        assert.equal(is4k, true);
        return MediaStatus.UNKNOWN;
      },
      complete: (status) => updates.push(status),
      feedback: (value) => feedback.push(value),
    });
    assert.equal(submissions, 1);
    assert.deepEqual(updates, [MediaStatus.UNKNOWN]);
    assert.deepEqual(feedback, ['error']);
  });
}

it('never invents availability if authoritative refresh fails', async () => {
  const updates: (MediaStatus | undefined)[] = [];
  const feedback: string[] = [];
  await handlePriorityMovieRequest({
    is4k: false,
    submit: async () => ({ status: MediaRequestStatus.COMPLETED }),
    refresh: async () => {
      throw new Error('unavailable');
    },
    complete: (status) => updates.push(status),
    feedback: (value) => feedback.push(value),
  });
  assert.deepEqual(updates, [undefined]);
  assert.deepEqual(feedback, ['error']);
});
