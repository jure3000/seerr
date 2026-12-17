import {
  MediaRequestStatus as R,
  MediaStatus as S,
} from '@server/constants/media';
import { Permission, hasPermission } from '@server/lib/permissions';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  getCollectionRequestActions,
  getMovieRequestActions,
  getPosterStatus,
} from './movieRequestActions';

it('chooses a collection alternate when primary is not eligible for any part', () => {
  assert.deepEqual(
    getCollectionRequestActions(
      '4k',
      () => true,
      true,
      [
        { status: S.UNKNOWN, status4k: S.AVAILABLE },
        {
          status: S.UNKNOWN,
          status4k: S.PENDING,
          requests: [{ is4k: true, status: R.PENDING }],
        },
      ],
      ['4k', 'standard']
    ),
    ['standard']
  );
  assert.deepEqual(
    getCollectionRequestActions('4k', () => true, true, undefined, [
      '4k',
      'standard',
    ]),
    []
  );
});

it('orders collection resolutions and excludes missing defaults or permission', () => {
  const parts = [{ status: S.UNKNOWN, status4k: S.UNKNOWN }];
  assert.deepEqual(
    getCollectionRequestActions('4k', () => true, true, parts, [
      '4k',
      'standard',
    ]),
    ['4k', 'standard']
  );
  assert.deepEqual(
    getCollectionRequestActions('standard', () => true, true, parts, [
      '4k',
      'standard',
    ]),
    ['standard', '4k']
  );
  assert.deepEqual(
    getCollectionRequestActions('standard', () => true, true, parts, ['4k']),
    ['4k']
  );
  assert.deepEqual(
    getCollectionRequestActions('4k', () => true, true, parts, ['standard']),
    ['standard']
  );
  assert.deepEqual(
    getCollectionRequestActions('4k', () => true, false, parts, [
      '4k',
      'standard',
    ]),
    ['standard']
  );
  const standardOnly = (permissions: Permission[]) =>
    !permissions.includes(Permission.REQUEST_4K);
  assert.deepEqual(
    getCollectionRequestActions('4k', standardOnly, true, parts, [
      '4k',
      'standard',
    ]),
    ['standard']
  );
  assert.deepEqual(
    getCollectionRequestActions(
      '4k',
      () => true,
      true,
      [
        { status: S.BLOCKLISTED, status4k: S.UNKNOWN },
        { status: S.AVAILABLE, status4k: S.PROCESSING },
        {
          status: S.PENDING,
          status4k: S.PENDING,
          requests: [
            { is4k: false, status: R.PENDING },
            { is4k: true, status: R.PENDING },
          ],
        },
      ],
      ['4k', 'standard']
    ),
    []
  );
});

it('offers a collection resolution selectable by the stock modal even for pending status without a request', () => {
  assert.deepEqual(
    getCollectionRequestActions('4k', () => true, true, [
      { status: S.AVAILABLE, status4k: S.PENDING },
    ]),
    ['4k']
  );
});

it('combines both movie resolutions without hiding availability or blocklisting', () => {
  for (const [standard, uhd, expected] of [
    [S.UNKNOWN, S.UNKNOWN, S.UNKNOWN],
    [S.UNKNOWN, S.AVAILABLE, S.AVAILABLE],
    [S.AVAILABLE, S.AVAILABLE, S.AVAILABLE],
    [S.PENDING, S.AVAILABLE, S.AVAILABLE],
    [S.PROCESSING, S.AVAILABLE, S.AVAILABLE],
    [S.DELETED, S.AVAILABLE, S.AVAILABLE],
    [S.PENDING, S.PROCESSING, S.PROCESSING],
    [S.UNKNOWN, S.PENDING, S.PENDING],
    [S.PROCESSING, S.PROCESSING, S.PROCESSING],
    [S.PENDING, S.PENDING, S.PENDING],
    [S.UNKNOWN, S.DELETED, S.DELETED],
  ]) {
    assert.equal(getPosterStatus('movie', true, standard, uhd), expected);
    assert.equal(getPosterStatus('movie', true, uhd, standard), expected);
    assert.equal(getPosterStatus('movie', false, standard, uhd), standard);
  }
  assert.equal(
    getPosterStatus('tv', true, S.PARTIALLY_AVAILABLE, S.PROCESSING),
    S.PARTIALLY_AVAILABLE
  );
  assert.equal(
    getPosterStatus('tv', true, S.PARTIALLY_AVAILABLE, S.AVAILABLE),
    S.AVAILABLE
  );
  assert.equal(getPosterStatus('tv', true, S.UNKNOWN, S.PENDING), S.UNKNOWN);
});
it('poster precedence preserves the reference standard blocklist guard but not a 4k-only blocklist', () => {
  assert.equal(
    getPosterStatus('movie', true, S.BLOCKLISTED, S.AVAILABLE),
    S.BLOCKLISTED
  );
  assert.equal(
    getPosterStatus('movie', true, S.AVAILABLE, S.BLOCKLISTED),
    S.AVAILABLE
  );
  assert.equal(
    getPosterStatus('movie', true, S.UNKNOWN, S.BLOCKLISTED),
    S.UNKNOWN
  );
  assert.equal(
    getPosterStatus('movie', true, S.BLOCKLISTED, S.UNKNOWN),
    S.BLOCKLISTED
  );
  assert.equal(
    getPosterStatus('movie', true, S.BLOCKLISTED, S.BLOCKLISTED),
    S.BLOCKLISTED
  );
  assert.equal(
    getPosterStatus('movie', false, S.AVAILABLE, S.BLOCKLISTED),
    S.AVAILABLE
  );
  assert.equal(
    getPosterStatus('movie', false, S.BLOCKLISTED, S.AVAILABLE),
    S.BLOCKLISTED
  );
  assert.equal(
    getPosterStatus('movie', true, undefined, S.BLOCKLISTED),
    S.BLOCKLISTED
  );
});

it('matches stock detail request buttons for each history status and resolution', () => {
  for (const is4k of [false, true]) {
    for (const status of [
      R.PENDING,
      R.APPROVED,
      R.DECLINED,
      R.FAILED,
      R.COMPLETED,
    ]) {
      for (const mediaStatus of [S.UNKNOWN, S.DELETED]) {
        const resolution = is4k ? '4k' : 'standard';
        const actions = getMovieRequestActions(resolution, () => true, true, {
          status: is4k ? S.AVAILABLE : mediaStatus,
          status4k: is4k ? mediaStatus : S.AVAILABLE,
          requests: [{ is4k, status }],
        });
        assert.equal(
          actions.includes(resolution),
          mediaStatus === S.UNKNOWN || status !== R.PENDING,
          `${resolution}, media=${mediaStatus}, request=${status}`
        );
      }
    }
  }
});

it('keeps detail request eligibility independent for mixed blocklist resolutions', () => {
  for (const primary of ['standard', '4k'] as const) {
    for (const status of [S.UNKNOWN, S.DELETED]) {
      assert.deepEqual(
        getMovieRequestActions(primary, () => true, true, {
          status,
          status4k: S.BLOCKLISTED,
        }),
        ['standard']
      );
      assert.deepEqual(
        getMovieRequestActions(primary, () => true, true, {
          status: S.BLOCKLISTED,
          status4k: status,
        }),
        ['4k']
      );
    }
    assert.deepEqual(
      getMovieRequestActions(primary, () => true, true, {
        status: S.BLOCKLISTED,
        status4k: S.BLOCKLISTED,
      }),
      []
    );
  }
});

it('reference poster quick action blocks a standard blocklist but not a 4k-only blocklist', () => {
  for (const primary of ['standard', '4k'] as const) {
    assert.deepEqual(
      getMovieRequestActions(
        primary,
        () => true,
        true,
        { status: S.UNKNOWN, status4k: S.BLOCKLISTED },
        undefined,
        'poster'
      ),
      ['standard']
    );
    assert.deepEqual(
      getMovieRequestActions(
        primary,
        () => true,
        true,
        { status: S.BLOCKLISTED, status4k: S.UNKNOWN },
        undefined,
        'poster'
      ),
      []
    );
    assert.deepEqual(
      getMovieRequestActions(
        primary,
        () => true,
        true,
        { status: S.BLOCKLISTED, status4k: S.BLOCKLISTED },
        undefined,
        'poster'
      ),
      []
    );
  }
});

it('poster action follows stock status eligibility irrespective of history', () => {
  for (const is4k of [false, true]) {
    for (const mediaStatus of [
      S.UNKNOWN,
      S.PENDING,
      S.PROCESSING,
      S.PARTIALLY_AVAILABLE,
      S.AVAILABLE,
      S.DELETED,
    ]) {
      for (const status of [
        R.PENDING,
        R.APPROVED,
        R.DECLINED,
        R.FAILED,
        R.COMPLETED,
      ]) {
        const resolution = is4k ? '4k' : 'standard';
        const actions = getMovieRequestActions(
          resolution,
          () => true,
          true,
          {
            status: is4k ? S.AVAILABLE : mediaStatus,
            status4k: is4k ? mediaStatus : S.AVAILABLE,
            requests: [{ is4k, status }],
          },
          undefined,
          'poster'
        );
        assert.equal(
          actions.includes(resolution),
          mediaStatus === S.UNKNOWN || mediaStatus === S.DELETED
        );
      }
    }
  }
});

it('poster retains the stock deleted action even with pending history in either resolution', () => {
  for (const is4k of [false, true]) {
    const resolution = is4k ? '4k' : 'standard';
    const actions = Reflect.apply(getMovieRequestActions, undefined, [
      resolution,
      () => true,
      true,
      {
        status: is4k ? S.AVAILABLE : S.DELETED,
        status4k: is4k ? S.DELETED : S.AVAILABLE,
        requests: [{ is4k, status: R.PENDING }],
      },
      undefined,
      'poster',
    ]);
    assert.deepEqual(actions, [resolution]);
  }
});

it('orders the eligible explicit actions; quick request is only the first', () => {
  assert.deepEqual(
    getMovieRequestActions('4k', () => true, true, undefined, ['4k']),
    ['4k']
  );
  const both = Permission.REQUEST_MOVIE | Permission.REQUEST_4K_MOVIE;
  const actions = (
    permissions = both,
    enabled = true,
    status = S.UNKNOWN,
    status4k = S.UNKNOWN,
    primary: '4k' | 'standard' = '4k'
  ) =>
    getMovieRequestActions(
      primary,
      (required, options) => hasPermission(required, permissions, options),
      enabled,
      { status, status4k }
    );
  assert.deepEqual(actions(), ['4k', 'standard']);
  assert.deepEqual(actions(both, true, S.UNKNOWN, S.DELETED, 'standard'), [
    'standard',
    '4k',
  ]);
  assert.deepEqual(actions(Permission.REQUEST), ['standard']);
  assert.deepEqual(actions(Permission.REQUEST_4K), ['4k']);
  assert.deepEqual(actions(Permission.REQUEST_TV), []);
  assert.deepEqual(actions(both, false), ['standard']);
  for (const status of [S.PENDING, S.PROCESSING, S.AVAILABLE]) {
    assert.deepEqual(actions(both, true, status), ['4k']);
    assert.deepEqual(actions(both, true, S.UNKNOWN, status), ['standard']);
    assert.deepEqual(actions(both, true, status, status), []);
  }
  assert.deepEqual(actions(both, true, S.BLOCKLISTED), ['4k']);
  for (const status of [
    R.PENDING,
    R.APPROVED,
    R.FAILED,
    R.DECLINED,
    R.COMPLETED,
  ]) {
    assert.deepEqual(
      getMovieRequestActions('4k', () => true, true, {
        status4k: S.DELETED,
        requests: [{ is4k: true, status }],
      }),
      status === R.PENDING ? ['standard'] : ['4k', 'standard']
    );
  }
});
