import { MediaType, MediaStatus as S } from '@server/constants/media';
import { getRepository } from '@server/datasource';
import Media from '@server/entity/Media';
import { getSettings } from '@server/lib/settings';
import { setupTestDb } from '@server/test/db';
import express from 'express';
import assert from 'node:assert/strict';
import { beforeEach, it, mock } from 'node:test';
import request from 'supertest';
import router from './index';
setupTestDb();
const settings = getSettings();
mock.method(settings, 'save', async () => undefined);
const app = express();
app.use(express.json());
app.use(router);
const endpoint = '/service/movie-request-priority';
const admin = () =>
  request(app).get(endpoint).set('X-API-Key', settings.main.apiKey);
const servers = '/settings/radarr';
const add = (body: object) =>
  request(app).post(servers).set('X-API-Key', settings.main.apiKey).send(body);
const update = (body: object) =>
  request(app)
    .put(servers + '/0')
    .set('X-API-Key', settings.main.apiKey)
    .send(body);
const primary = {
  is4k: true,
  isDefault: true,
  requestPriority: 'primary',
  hostname: 'private.invalid',
};
const secondary = {
  is4k: false,
  isDefault: true,
  requestPriority: 'secondary',
};
beforeEach(() => {
  settings.radarr = [];
  settings.main.apiKey = 'fixture';
});
it('authenticates, projects only roles and refuses implicit demotion', async () => {
  await request(app).get(endpoint).expect(403);
  await add(primary).expect(201);
  await admin().expect(200, { movieRequestPriority: null });
  await add({ ...secondary, requestPriority: 'primary' }).expect(400);
  await add({ ...secondary, is4k: true }).expect(400);
  await add({ ...secondary, isDefault: false }).expect(400);
  await add({ ...primary, requestPriority: 'unspecified' }).expect(400);
  await add(secondary).expect(201);
  await admin()
    .set('X-API-User', '2')
    .expect(200, {
      movieRequestPriority: { primary: '4k', secondary: 'standard' },
    });
  await update({ ...primary, requestPriority: 'secondary' }).expect(400);
  await update({ ...primary, requestPriority: 'unspecified' }).expect(200);
  await admin().expect(200, { movieRequestPriority: null });
});
it('paginates the union once, requires a date, retains partial TV and legacy behavior', async () => {
  const repo = getRepository(Media);
  const pairs = [
    [S.UNKNOWN, S.AVAILABLE],
    [S.AVAILABLE, S.AVAILABLE],
    [S.AVAILABLE, S.UNKNOWN],
    [S.UNKNOWN, S.PARTIALLY_AVAILABLE],
    [S.PENDING, S.PROCESSING],
    [S.UNKNOWN, S.AVAILABLE],
  ];
  for (const [i, [status, status4k]] of pairs.entries())
    await repo.save(
      new Media({
        tmdbId: i + 10,
        mediaType: i === 3 ? MediaType.TV : MediaType.MOVIE,
        status,
        status4k,
        mediaAddedAt: i === 5 ? undefined : new Date(Date.UTC(2020, 0, 10 - i)),
      })
    );
  await repo.update({ tmdbId: 15 }, { mediaAddedAt: () => 'NULL' });
  const page = async (extra: string) => {
    const { body } = await request(app)
      .get('/media?filter=allavailable&sort=mediaAdded&take=2' + extra)
      .set('X-API-Key', settings.main.apiKey)
      .expect(200);
    return [
      body.pageInfo.results,
      ...body.results.map((entry: Media) => entry.tmdbId),
    ];
  };
  const both = '&include4k=true';
  assert.deepEqual(await page(both), [2, 11, 12]);
  await add(primary).expect(201);
  await add(secondary).expect(201);
  assert.deepEqual(await page(''), [2, 11, 12]);
  assert.deepEqual(await page(both), [4, 10, 11]);
  assert.deepEqual(await page(both + '&skip=2'), [4, 12, 13]);
});
