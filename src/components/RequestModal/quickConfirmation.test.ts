/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any, @next/next/no-assign-module-variable -- VM loads real TS components with controlled module boundaries. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Render the real modal component and hook, replacing network/UI boundaries only.
const load = (file: string, resolve: (name: string) => unknown) => {
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`)(
    resolve,
    module,
    module.exports
  );
  return module.exports as Record<string, any>;
};

it('poster quick movie confirmation identifies the chosen resolution during fallback and posts it once', async () => {
  for (const [priorityData, priorityError, serverData, is4k, serverError] of [
    [undefined, undefined, undefined, false],
    [{ movieRequestPriority: null }, undefined, undefined, false],
    [
      { movieRequestPriority: { primary: 'bogus', secondary: null } },
      undefined,
      [],
      false,
    ],
    [
      { movieRequestPriority: { primary: '4k', secondary: null } },
      new Error('offline'),
      [{ is4k: true, isDefault: true }],
      false,
    ],
    [
      { movieRequestPriority: { primary: '4k', secondary: null } },
      new Error('offline'),
      [{ is4k: true, isDefault: true }],
      true,
    ],
    [
      { movieRequestPriority: { primary: '4k', secondary: null } },
      undefined,
      [{ is4k: true, isDefault: true }],
      false,
      new Error('radarr offline'),
    ],
    [
      { movieRequestPriority: { primary: '4k', secondary: null } },
      undefined,
      [{ is4k: true, isDefault: true }],
      true,
      new Error('radarr offline'),
    ],
    [
      { movieRequestPriority: { primary: 'standard', secondary: null } },
      undefined,
      [
        { is4k: false, isDefault: true },
        { is4k: true, isDefault: true },
      ],
      false,
    ],
    [
      { movieRequestPriority: { primary: '4k', secondary: null } },
      undefined,
      [
        { is4k: true, isDefault: true },
        { is4k: false, isDefault: true },
      ],
      true,
    ],
  ] as const) {
    const calls: unknown[] = [];
    let modal: any;
    const swr = (key: string) =>
      key === '/api/v1/service/movie-request-priority'
        ? { data: priorityData, error: priorityError }
        : key === '/api/v1/service/radarr'
          ? { data: serverData, error: serverError }
          : key?.includes('/quota')
            ? { data: { movie: { restricted: false, limit: 0 } } }
            : { data: { id: 100, title: 'Fixture' } };
    const priority = load('src/hooks/useMovieRequestPriority.ts', (name) =>
      name === 'swr' ? { __esModule: true, default: swr } : require(name)
    );
    const resolver = (name: string): any => {
      if (name === '@app/hooks/useMovieRequestPriority') return priority;
      if (name === '@app/hooks/useSettings')
        return {
          __esModule: true,
          default: () => ({ currentSettings: { movie4kEnabled: true } }),
        };
      if (name === '@app/hooks/useToasts')
        return { __esModule: true, default: () => ({ addToast: () => {} }) };
      if (name === '@app/hooks/useUser')
        return {
          useUser: () => ({ user: { id: 1 }, hasPermission: () => true }),
        };
      if (name === 'swr')
        return { __esModule: true, default: swr, mutate: () => {} };
      if (name === '@app/components/Common/Modal')
        return {
          __esModule: true,
          default: (props: any) => {
            modal = props;
            return React.createElement('button', null, props.okText);
          },
        };
      if (name === '@app/utils/defineMessages')
        return {
          __esModule: true,
          default: (_: string, messages: unknown) => messages,
        };
      if (name === '@app/i18n/globalMessages')
        return {
          __esModule: true,
          default: {
            request: 'Request',
            requestStandard: 'Request Standard',
            request4k: 'Request in 4K',
          },
        };
      if (name === 'react-intl')
        return {
          useIntl: () => ({ formatMessage: (message: string) => message }),
        };
      if (name === '@app/utils/movieRequestActions')
        return require('../../utils/movieRequestActions');
      if (name === './sendMovieRequest')
        return load(
          'src/components/RequestModal/sendMovieRequest.ts',
          (dependency) =>
            dependency === 'axios'
              ? {
                  __esModule: true,
                  default: {
                    post: async (...args: unknown[]) => {
                      calls.push(args);
                      return { data: { status: 1 } };
                    },
                  },
                }
              : require(dependency)
        );
      if (name.startsWith('@app/components/'))
        return { __esModule: true, default: () => null };
      return require(name);
    };
    const Component = load(
      'src/components/RequestModal/MovieRequestModal.tsx',
      resolver
    ).default;
    const html = renderToStaticMarkup(
      React.createElement(Component, {
        tmdbId: 100,
        is4k,
        showResolution: true,
      })
    );
    assert.match(html, is4k ? /Request in 4K/ : /Request Standard/);
    if (priorityError || serverError) assert.equal(priority.default(), null);
    await modal.onOk();
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], [
      '/api/v1/request',
      {
        mediaId: 100,
        mediaType: 'movie',
        is4k,
        ignoreQuota: undefined,
        serverId: undefined,
        profileId: undefined,
        rootFolder: undefined,
        userId: undefined,
        tags: undefined,
      },
    ]);
    if (!is4k && priority.default() === null) {
      const stockHtml = renderToStaticMarkup(
        React.createElement(Component, { tmdbId: 100, is4k: false })
      );
      assert.equal(stockHtml, '<button>Request</button>');
    }
  }
});

it('allows failed-history confirmation and surfaces a 409 without retrying another resolution', async () => {
  const calls: unknown[] = [];
  const toasts: unknown[] = [];
  const completions: unknown[][] = [];
  let modal: any;
  let fixtureIs4k = false;
  let fixtureRequestStatus = 4;
  let fixtureMediaStatus = 1;
  let failRefresh = false;
  let noMedia = false;
  const swr = (key: string) =>
    key?.includes('/quota')
      ? { data: { movie: { restricted: false, limit: 98 } } }
      : {
          data: {
            id: 93105,
            title: 'Fixture',
            mediaInfo: {
              status: fixtureMediaStatus,
              status4k: fixtureMediaStatus,
              requests: [{ is4k: fixtureIs4k, status: fixtureRequestStatus }],
            },
          },
        };
  const resolver = (name: string): any => {
    if (name === '@app/hooks/useMovieRequestPriority')
      return {
        __esModule: true,
        default: () => ({
          primary: 'standard',
          availableResolutions: ['standard', '4k'],
        }),
      };
    if (name === '@app/hooks/useSettings')
      return {
        __esModule: true,
        default: () => ({ currentSettings: { movie4kEnabled: true } }),
      };
    if (name === '@app/hooks/useToasts')
      return {
        __esModule: true,
        default: () => ({
          addToast: (...args: unknown[]) => toasts.push(args),
        }),
      };
    if (name === '@app/hooks/useUser')
      return {
        useUser: () => ({ user: { id: 992 }, hasPermission: () => true }),
      };
    if (name === 'swr')
      return { __esModule: true, default: swr, mutate: () => {} };
    if (name === 'axios')
      return {
        __esModule: true,
        default: {
          get: async () => {
            if (failRefresh) throw new Error('offline');
            if (noMedia) return { data: { id: 93105 } };
            return { data: swr('/api/v1/movie/93105').data };
          },
        },
      };
    if (name === '@app/components/Common/Modal')
      return {
        __esModule: true,
        default: (props: any) => {
          modal = props;
          return React.createElement(
            'button',
            { disabled: props.okDisabled },
            props.okText
          );
        },
      };
    if (name === '@app/utils/defineMessages')
      return {
        __esModule: true,
        default: (_: string, messages: unknown) => messages,
      };
    if (name === '@app/i18n/globalMessages')
      return {
        __esModule: true,
        default: { requestStandard: 'Request Standard' },
      };
    if (name === 'react-intl')
      return {
        useIntl: () => ({ formatMessage: (message: string) => message }),
      };
    if (name === '@app/utils/movieRequestActions')
      return require('../../utils/movieRequestActions');
    if (name === './sendMovieRequest')
      return load(
        'src/components/RequestModal/sendMovieRequest.ts',
        (dependency) =>
          dependency === 'axios'
            ? {
                __esModule: true,
                default: {
                  post: async (...args: unknown[]) => {
                    calls.push(args);
                    throw Object.assign(new Error('Conflict'), {
                      response: { status: 409 },
                    });
                  },
                },
              }
            : require(dependency)
      );
    if (name.startsWith('@app/components/'))
      return { __esModule: true, default: () => null };
    return require(name);
  };
  const Component = load(
    'src/components/RequestModal/MovieRequestModal.tsx',
    resolver
  ).default;
  const html = renderToStaticMarkup(
    React.createElement(Component, {
      tmdbId: 93105,
      is4k: false,
      showResolution: true,
      onComplete: (...args: unknown[]) => completions.push(args),
    })
  );
  assert.doesNotMatch(html, /disabled/);
  await modal.onOk();
  assert.equal(calls.length, 1);
  assert.equal((calls[0] as any[])[1].is4k, false);
  assert.equal((calls[0] as any[])[1].mediaId, 93105);
  assert.equal(toasts.length, 1);
  assert.equal((toasts[0] as any[])[1].appearance, 'error');
  assert.equal(completions[0][0], 1);
  assert.deepEqual((completions[0][1] as any).requests, [
    { is4k: false, status: 4 },
  ]);
  fixtureIs4k = true;
  renderToStaticMarkup(
    React.createElement(Component, {
      tmdbId: 93105,
      is4k: true,
      showResolution: true,
      onComplete: (...args: unknown[]) => completions.push(args),
    })
  );
  assert.equal(modal.okDisabled, false);
  await modal.onOk();
  assert.equal(calls.length, 2);
  assert.equal((calls[1] as any[])[1].is4k, true);
  assert.equal(toasts.length, 2);
  assert.equal(completions[1][0], 1);
  assert.deepEqual((completions[1][1] as any).requests, [
    { is4k: true, status: 4 },
  ]);
  failRefresh = true;
  await modal.onOk();
  assert.equal(calls.length, 3);
  assert.deepEqual(completions[2], [undefined, undefined]);
  assert.equal((toasts[2] as any[])[1].appearance, 'error');
  failRefresh = false;
  noMedia = true;
  await modal.onOk();
  assert.equal(calls.length, 4);
  assert.deepEqual(completions[3], [1, null]);
  // Stock modal eligibility does not inspect media or request status.
  for (fixtureIs4k of [false, true]) {
    for (fixtureMediaStatus of [1, 2, 3, 4, 5, 6, 7]) {
      for (fixtureRequestStatus of [1, 2, 3, 4, 5]) {
        const rendered = renderToStaticMarkup(
          React.createElement(Component, { tmdbId: 93105, is4k: fixtureIs4k })
        );
        assert.doesNotMatch(
          rendered,
          /disabled/,
          `is4k=${fixtureIs4k}, media=${fixtureMediaStatus}, request=${fixtureRequestStatus}`
        );
      }
    }
  }
});

it('detail request button exposes failed-history actions in both resolutions', () => {
  let priorityEnabled = true;
  const resolver = (name: string): any => {
    if (name === '@app/hooks/useMovieRequestPriority')
      return {
        __esModule: true,
        default: () =>
          priorityEnabled
            ? {
                primary: 'standard',
                availableResolutions: ['standard', '4k'],
              }
            : null,
      };
    if (name === '@app/hooks/useSettings')
      return {
        __esModule: true,
        default: () => ({ currentSettings: { movie4kEnabled: true } }),
      };
    if (name === '@app/hooks/useUser')
      return {
        ...require('@server/lib/permissions'),
        useUser: () => ({
          user: { id: 1 },
          hasPermission: (p: any) => Array.isArray(p),
        }),
      };
    if (name === '@app/utils/movieRequestActions')
      return require('../../utils/movieRequestActions');
    if (name === '@app/utils/defineMessages')
      return {
        __esModule: true,
        default: (_: string, messages: unknown) => messages,
      };
    if (name === '@app/i18n/globalMessages')
      return {
        __esModule: true,
        default: {
          request: 'Request',
          requestStandard: 'Request Standard',
          request4k: 'Request 4K',
        },
      };
    if (name === 'react-intl')
      return {
        useIntl: () => ({ formatMessage: (message: string) => message }),
      };
    if (name === '@app/components/Common/ButtonWithDropdown') {
      const Button = (props: any) =>
        React.createElement('div', null, props.text, props.children);
      Button.Item = (props: any) =>
        React.createElement('div', null, props.children);
      return { __esModule: true, default: Button };
    }
    if (name === '@app/components/RequestModal')
      return { __esModule: true, default: () => null };
    if (name.startsWith('@heroicons/'))
      return new Proxy({}, { get: () => () => null });
    return require(name);
  };
  const Component = load(
    'src/components/RequestButton/index.tsx',
    resolver
  ).default;
  const html = renderToStaticMarkup(
    React.createElement(Component, {
      tmdbId: 93105,
      mediaType: 'movie',
      onUpdate: () => {},
      media: {
        status: 1,
        status4k: 1,
        requests: [
          { status: 4, is4k: false },
          { status: 4, is4k: true },
        ],
      },
    })
  );
  assert.match(html, /Request Standard/);
  assert.match(html, /Request 4K/);
  for (priorityEnabled of [false, true]) {
    for (const [status, status4k, expected] of [
      [1, 6, 'standard'],
      [6, 1, '4k'],
      [6, 6, 'none'],
    ] as const) {
      const rendered = renderToStaticMarkup(
        React.createElement(Component, {
          tmdbId: 93105,
          mediaType: 'movie',
          onUpdate: () => {},
          media: { status, status4k, requests: [] },
        })
      );
      assert.equal(
        rendered.includes('Request 4K'),
        expected === '4k',
        `priority=${priorityEnabled} status=${status} status4k=${status4k}`
      );
      assert.equal(
        rendered.includes(priorityEnabled ? 'Request Standard' : 'Request'),
        expected === 'standard' || (!priorityEnabled && expected === '4k'),
        `priority=${priorityEnabled} status=${status} status4k=${status4k}`
      );
    }
  }
});

it('title card renders reference blocklist precedence and quick actions in priority and legacy modes', () => {
  let priorityEnabled = true;
  const resolver = (name: string): any => {
    if (name === '@app/hooks/useMovieRequestPriority')
      return {
        __esModule: true,
        default: () =>
          priorityEnabled
            ? { primary: '4k', availableResolutions: ['4k', 'standard'] }
            : null,
      };
    if (name === '@app/hooks/useSettings')
      return {
        __esModule: true,
        default: () => ({ currentSettings: { movie4kEnabled: true } }),
      };
    if (name === '@app/hooks/useUser')
      return {
        ...require('@server/lib/permissions'),
        UserType: { PLEX: 1 },
        useUser: () => ({ user: { id: 1 }, hasPermission: () => true }),
      };
    if (name === '@app/hooks/useIsTouch') return { useIsTouch: () => false };
    if (name === '@app/hooks/useToasts')
      return { __esModule: true, default: () => ({ addToast: () => {} }) };
    if (name === '@app/utils/movieRequestActions')
      return require('../../utils/movieRequestActions');
    if (name === '@app/utils/typeHelpers')
      return { withProperties: (component: unknown) => component };
    if (name === '@app/utils/defineMessages')
      return {
        __esModule: true,
        default: (_: string, messages: unknown) => messages,
      };
    if (name === '@app/i18n/globalMessages')
      return {
        __esModule: true,
        default: {
          movie: 'Movie',
          request: 'Request',
          requestStandard: 'Request Standard',
          request4k: 'Request 4K',
        },
      };
    if (name === 'react-intl')
      return {
        useIntl: () => ({ formatMessage: (message: string) => message }),
      };
    if (name === 'swr')
      return {
        __esModule: true,
        default: () => ({ data: undefined, mutate: () => {} }),
        mutate: () => {},
      };
    if (name === '@headlessui/react')
      return {
        Transition: (props: any) => (props.show ? props.children : null),
      };
    if (name === 'next/link')
      return {
        __esModule: true,
        default: (props: any) => React.createElement('a', null, props.children),
      };
    if (name === '@app/components/Common/StatusBadgeMini')
      return {
        __esModule: true,
        default: (props: any) =>
          React.createElement('span', null, `badge:${props.status}`),
      };
    if (name === '@app/components/Common/Button')
      return {
        __esModule: true,
        default: (props: any) =>
          React.createElement('button', null, props.children),
      };
    if (
      name.startsWith('@app/components/') ||
      name.startsWith('@app/assets/') ||
      name.startsWith('@heroicons/')
    )
      return new Proxy(
        { __esModule: true, default: () => null },
        {
          get: (target, key) =>
            key in target ? (target as any)[key] : () => null,
        }
      );
    return require(name);
  };
  const Component = load(
    'src/components/TitleCard/index.tsx',
    resolver
  ).default;
  const render = (status: number, status4k: number) =>
    renderToStaticMarkup(
      React.createElement(Component, {
        id: 1,
        title: 'Fixture',
        mediaType: 'movie',
        mediaInfo: { status, status4k, requests: [] },
      })
    );
  for (priorityEnabled of [false, true]) {
    assert.match(render(6, 5), /badge:6/);
    assert.match(render(5, 6), /badge:5/);
    assert.match(render(6, 6), /badge:6/);
    assert.doesNotMatch(render(6, 1), /Request(?: Standard| 4K)?/);
    assert.match(render(1, 6), /Request/);
    assert.doesNotMatch(render(6, 6), /Request(?: Standard| 4K)?/);
  }
});

it('collection quick confirmation identifies the resolution and sends that resolution', async () => {
  for (const is4k of [false, true]) {
    const calls: unknown[] = [];
    let modal: { title: string; onOk: () => Promise<void> } | undefined;
    const react = {
      ...React,
      useState: (initial: unknown) =>
        React.useState(Array.isArray(initial) ? [100] : initial),
    };
    const swr = (key: string) =>
      key?.includes('/quota')
        ? { data: { movie: { restricted: false, limit: 0 } } }
        : { data: { name: 'Fixture', parts: [{ id: 100 }] } };
    const resolver = (name: string): unknown => {
      if (name === 'react')
        return { __esModule: true, ...react, default: react };
      if (name === '@app/hooks/useToasts')
        return { __esModule: true, default: () => ({ addToast: () => {} }) };
      if (name === '@app/hooks/useUser')
        return {
          useUser: () => ({ user: { id: 1 }, hasPermission: () => false }),
        };
      if (name === 'swr')
        return { __esModule: true, default: swr, mutate: () => {} };
      if (name === '@app/components/Common/Modal')
        return {
          __esModule: true,
          default: (props: typeof modal) => {
            modal = props;
            return React.createElement('span', null, props?.title);
          },
        };
      if (name === '@app/utils/defineMessages')
        return {
          __esModule: true,
          default: (_: string, messages: unknown) => messages,
        };
      if (name === '@app/i18n/globalMessages')
        return {
          __esModule: true,
          default: { requestStandard: 'Request Standard' },
        };
      if (name === 'react-intl')
        return {
          useIntl: () => ({ formatMessage: (message: string) => message }),
        };
      if (name === 'axios')
        return {
          __esModule: true,
          default: {
            post: async (...args: unknown[]) => {
              calls.push(args);
              return {};
            },
          },
        };
      if (name.startsWith('@app/components/') || name.startsWith('@heroicons/'))
        return { __esModule: true, default: () => null };
      return require(name);
    };
    const Component = load(
      'src/components/RequestModal/CollectionRequestModal.tsx',
      resolver
    ).default;
    const html = renderToStaticMarkup(
      React.createElement(Component, { tmdbId: 55, is4k, showResolution: true })
    );
    assert.match(
      html,
      is4k ? /Request Collection in 4K/ : /Request Collection \(Standard\)/
    );
    assert.ok(modal);
    await modal.onOk();
    assert.deepEqual(calls, [
      ['/api/v1/request', { mediaId: 100, mediaType: 'movie', is4k }],
    ]);
    if (!is4k) {
      const stockHtml = renderToStaticMarkup(
        React.createElement(Component, { tmdbId: 55, is4k: false })
      );
      assert.equal(stockHtml, '<span>Request Collection</span>');
    }
  }
});
