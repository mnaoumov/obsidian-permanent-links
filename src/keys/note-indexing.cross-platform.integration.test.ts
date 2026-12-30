import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  expect,
  it
} from 'vitest';

it('does not ask about a note Obsidian is still indexing as if its keys had been removed', async () => {
  const result = await evalInObsidian({
    async callback({ app, lib: { waitUntil } }) {
      const SETTLE_TIMEOUT_IN_MILLISECONDS = 10_000;

      function isAccepted(path: string): boolean {
        return Boolean(app.metadataCache.getCache(path)?.frontmatter?.['keys-accepted']);
      }
      function isDialogOpen(): boolean {
        return document.querySelector('.permanent-links-key-edit') !== null;
      }

      const file = await app.vault.create('Indexing.md', '---\nkeys: [indexing]\n---\nBody');
      await waitUntil({ message: 'the key to be accepted', predicate: () => isAccepted('Indexing.md'), timeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS });
      const cache = app.metadataCache.getFileCache(file);
      const hash = app.metadataCache.fileCache[file.path]?.hash;
      if (!cache || !hash) {
        throw new Error('Missing cache');
      }
      // On every edit Obsidian stores the hash of the new content first and parses it second, so in between a note has no cache.
      Reflect.deleteProperty(app.metadataCache.metadataCache, hash);
      try {
        const isCacheMissing = app.metadataCache.getFileCache(file) === null;
        app.metadataCache.trigger('changed', file, '', cache);
        // Reconciliations run one at a time, so the second note is accepted only after the first one was handled.
        await app.vault.create('Indexing after.md', '---\nkeys: [indexing-after]\n---\nBody');
        await waitUntil({
          message: 'the next note to be handled',
          predicate: () => isDialogOpen() || isAccepted('Indexing after.md'),
          timeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS
        });
        return { isCacheMissing, isDialogOpen: isDialogOpen() };
      } finally {
        Reflect.set(app.metadataCache.metadataCache, hash, cache);
      }
    },
    vaultPath: getTemporaryVault().path
  });
  expect(result).toStrictEqual({ isCacheMissing: true, isDialogOpen: false });
});
