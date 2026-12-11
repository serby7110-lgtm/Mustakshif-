import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineChapterKey,
  deleteOfflineChapterAudio,
  downloadChapterAudioForOffline,
  formatOfflineChapterSize,
  getOfflineChapterRecord,
  matchCachedAudioResponse,
} from './offlineAudioCache';

function createMockCacheStorage() {
  const store = new Map<string, Map<string, Response>>();
  return {
    async open(name: string) {
      if (!store.has(name)) {
        store.set(name, new Map());
      }
      const bucket = store.get(name)!;
      return {
        async put(req: RequestInfo | URL, res: Response) {
          bucket.set(String(req), res);
        },
        async match(req: RequestInfo | URL) {
          return bucket.get(String(req));
        },
        async delete(req: RequestInfo | URL) {
          return bucket.delete(String(req));
        },
      } as unknown as Cache;
    },
  } as unknown as CacheStorage;
}

test('downloadChapterAudioForOffline stores tracks, computes byte size, matches cached track, and deletes cleanly', async () => {
  const mockCaches = createMockCacheStorage();
  const urls = [
    'https://example.test/serveAudio?paragraphIndex=0',
    'https://example.test/serveAudio?paragraphIndex=1',
  ];
  const progressEvents: Array<[number, number]> = [];

  const record = await downloadChapterAudioForOffline({
    storyId: 'samawal',
    chapterId: 'ch1',
    lang: 'ar',
    voice: 'male',
    urls,
    cacheStorage: mockCaches,
    onProgress: (done, total) => progressEvents.push([done, total]),
    fetcher: async () => new Response(new Uint8Array(4096), { status: 200 }),
  });

  assert.equal(record.key, buildOfflineChapterKey('samawal', 'ch1', 'ar', 'male'));
  assert.equal(record.byteSize, 8192);
  assert.equal(formatOfflineChapterSize(record), '8 KB');
  assert.deepEqual(progressEvents, [
    [1, 2],
    [2, 2],
  ]);

  const saved = getOfflineChapterRecord('samawal', 'ch1', 'ar', 'male');
  assert.ok(saved);
  assert.equal(saved?.urls.length, 2);

  const cachedResp = await matchCachedAudioResponse(urls[0], mockCaches);
  assert.ok(cachedResp);

  await deleteOfflineChapterAudio({
    storyId: 'samawal',
    chapterId: 'ch1',
    lang: 'ar',
    voice: 'male',
    cacheStorage: mockCaches,
  });

  assert.equal(getOfflineChapterRecord('samawal', 'ch1', 'ar', 'male'), null);
  assert.equal(await matchCachedAudioResponse(urls[0], mockCaches), null);
});
