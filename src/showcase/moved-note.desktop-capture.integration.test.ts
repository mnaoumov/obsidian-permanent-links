/**
 * @file
 *
 * Records the README's hero film on the demo vault's own `Materials/`: `Travel log` with its key, `Copy permanent
 * link` run from the palette, the note moved into a folder of its own, and the copied link opening it at its new
 * place.
 *
 * It writes PNG frames and a manifest into `demo-films/moved-note/` through `startFilm()`, and `npm run capture:films`
 * then encodes them into `images/films/` with `encode-demo-films`. The frames are ignored by git; the GIF, the MP4 and
 * the poster are committed.
 *
 * **The film ends on the frame it began with**, so the GIF does not jump when it repeats: the last step moves the note
 * back, removes the folders the move made, and opens it again in a fresh tab. `encode-demo-films --loop=fail` refuses
 * the film otherwise.
 *
 * **The palette is driven by trusted `pressKey`s**, because the film shows it reacting to typing. The clipboard write
 * is recorded rather than performed: the system clipboard rejects a window without document focus, and the copied
 * text is not what the frame shows anyway.
 *
 * Excluded from `npm run test:integration` by its file name, and routed by file to the `capture-films:desktop` project
 * in `scripts/vitest-config.ts`.
 */

import type { FileExplorerView } from '@obsidian-typings/obsidian-public-latest';
import type {
  MarkdownView,
  ObsidianProtocolData
} from 'obsidian';

import { startFilm } from '@mnaoumov/obsidian-dev-toolkit/demo-films/film-recorder';
import { join } from 'node:path';
import process from 'node:process';
import {
  applyObsidianTheme,
  captureObsidianScreenshot,
  evalInObsidian,
  pollInObsidian,
  readPngDimensions
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

/**
 * The README film shape: 1200x720 CSS pixels, shown at width 600.
 */
const WIDTH_IN_PIXELS = 1200;
const HEIGHT_IN_PIXELS = 720;

const FILMS_DIRECTORY = join(process.cwd(), 'demo-films');
const FILM_NAME = 'moved-note';

const PLUGIN_ID = 'permanent-links';
const KEY = 'travel-log';
const MOVED_FOLDER = 'Materials/02 Moved and deleted files';
const ORIGINAL_PATH = `${MOVED_FOLDER}/Travel log.md`;
const NEW_FOLDER = `${MOVED_FOLDER}/Trips/Travel log`;
const MOVED_PATH = `${NEW_FOLDER}/index.md`;
const START_PATH = '00 Start.md';

const PROMPT_SELECTOR = '.prompt';
const SELECTED_ROW_SELECTOR = '.suggestion-item.is-selected';
const COPIED_NOTICE_TEXT = 'Permanent link copied.';

/**
 * A render settle: a poll can say the state behind a frame has arrived, never that its pixels have.
 */
const SETTLE_DELAY_IN_MILLISECONDS = 900;

const WAIT_TIMEOUT_IN_MILLISECONDS = 60_000;

/**
 * The part of Electron's `BrowserWindow` the film sizes the window with.
 */
interface ElectronBrowserWindow {
  readonly setContentSize: (width: number, height: number) => void;
}

/**
 * Electron's remote module, which reaches the main-process window from the renderer.
 */
interface ElectronRemote {
  readonly getCurrentWindow: () => ElectronBrowserWindow;
}

/**
 * The desktop renderer's window, which can load Electron's remote module.
 */
interface ElectronWindow extends Window {
  readonly require: (id: '@electron/remote') => ElectronRemote;
}

beforeAll(async () => {
  await applyObsidianTheme({ theme: 'dark', vaultPath: vaultPath() });
  await evalInObsidian({
    async callback({ app, heightInPixels, lib: { useVaultConfig, waitUntil }, widthInPixels }): Promise<void> {
      // The capture pins its viewport only for the length of a frame, so a window of any other size lays the explorer
      // Out twice: once when it is staged and again when it is shot.
      const RESIZE_SETTLE_DELAY_IN_MILLISECONDS = 500;
      const browserWindow = (activeWindow as ElectronWindow).require('@electron/remote').getCurrentWindow();
      browserWindow.setContentSize(widthInPixels, heightInPixels);
      await sleep(RESIZE_SETTLE_DELAY_IN_MILLISECONDS);
      browserWindow.setContentSize(2 * widthInPixels - activeWindow.innerWidth, 2 * heightInPixels - activeWindow.innerHeight);
      await waitUntil({
        message: 'the window to take the film size',
        predicate: () => activeWindow.innerWidth === widthInPixels && activeWindow.innerHeight === heightInPixels
      });

      // Each note opens with its own `# H1`, so the inline title would print every name twice.
      // Set through the harness rather than `vault.setConfig`, so a late `vault.reloadConfig` cannot undo it.
      await useVaultConfig({ values: { showInlineTitle: false } });
      app.updateInlineTitleDisplay();
      app.workspace.rightSplit.collapse();

      // Recorded, not written: see the file comment.
      // `navigator.clipboard` itself cannot be redefined, so the instance gets its own `writeText`.
      Object.defineProperty(activeWindow.navigator.clipboard, 'writeText', {
        configurable: true,
        value: async (): Promise<void> => {
          // Not `Promise.resolve()`: lint rewrites it into `noopAsync()`, which a serialized closure cannot see.
          await Promise.allSettled([]);
        }
      });
    },
    input: { heightInPixels: HEIGHT_IN_PIXELS, widthInPixels: WIDTH_IN_PIXELS },
    vaultPath: vaultPath()
  });

  await pollInObsidian({
    poll({ app }): boolean {
      return app.vault.getMarkdownFiles().every((file) => Object.hasOwn(app.metadataCache.resolvedLinks, file.path));
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the metadata cache never resolved every note',
    until: (isResolved: boolean): boolean => isResolved,
    vaultPath: vaultPath()
  });
});

describe('desktop demo film', () => {
  it('moved-note - copy a permanent link, move the note, open it by the link', async () => {
    const originalContent = await readOriginalContent();
    await resetNote(originalContent);

    const film = await startFilm({ filmsFolder: FILMS_DIRECTORY, name: FILM_NAME, theme: 'dark' });

    await film.shot(await shoot(), { caption: 'A note with a permanent key', hold: 2 });

    await openPalette();
    await typeKeys('copy permanent link');
    await waitForSelectedRow('Copy permanent link');
    await film.shot(await shoot(), { caption: 'Run Copy permanent link', hold: 1.2 });

    await pressEnterAndWaitForNotice();
    await film.shot(await shoot(), { caption: 'The link names the key, not the path', hold: 2 });

    await moveNote();
    await film.shot(await shoot(), { caption: 'Later, the note moves into a folder of its own', hold: 2 });

    await openLink();
    await film.shot(await shoot(), { caption: 'The same link still opens it', hold: 2.2 });

    await resetNote(originalContent);
    await film.shot(await shoot(), { caption: 'A note with a permanent key', hold: 0.5 });

    const manifest = await film.finish();
    expect(manifest.frames).toHaveLength(6);
  });
});

/**
 * Closes every notice, such as core's count of links it updated, which no frame is about.
 */
async function clearNotices(): Promise<void> {
  await evalInObsidian({
    callback(): void {
      for (const el of activeDocument.querySelectorAll(':scope .notice')) {
        el.detach();
      }
    },
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Moves the note into `Trips/Travel log/index.md`, shows the new folders, and opens the start note in its place.
 */
async function moveNote(): Promise<void> {
  await pollInObsidian({
    input: { movedPath: MOVED_PATH, newFolder: NEW_FOLDER, originalPath: ORIGINAL_PATH, startPath: START_PATH },
    poll({ app, movedPath, startPath }): boolean {
      const moved = app.vault.getFileByPath(movedPath);
      return !!moved && app.metadataCache.getFileCache(moved)?.frontmatter?.['keys'] !== undefined
        && app.workspace.getActiveFile()?.path === startPath;
    },
    async start({ app, newFolder, originalPath, startPath }): Promise<void> {
      const note = app.vault.getFileByPath(originalPath);
      if (!note) {
        throw new Error('The staged note is missing.');
      }
      await app.vault.createFolder(newFolder);
      await app.fileManager.renameFile(note, `${newFolder}/index.md`);
      await app.workspace.getLeaf(false).setViewState({ active: true, state: { file: startPath, mode: 'preview' }, type: 'markdown' });
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the note never moved',
    until: (isMoved: boolean): boolean => isMoved,
    vaultPath: vaultPath()
  });
  await showExplorer([MOVED_FOLDER, `${MOVED_FOLDER}/Trips`, NEW_FOLDER]);
  await clearNotices();
}

/**
 * Opens the permanent link exactly as Obsidian does when an `obsidian://permanent-links?...` link is clicked.
 */
async function openLink(): Promise<void> {
  await pollInObsidian({
    input: { key: KEY, movedPath: MOVED_PATH, pluginId: PLUGIN_ID },
    poll({ app, movedPath }): boolean {
      return app.workspace.getActiveFile()?.path === movedPath;
    },
    start({ app, key, pluginId }): void {
      const handler = app.workspace.protocolHandler.handlers.get(pluginId);
      if (!handler) {
        throw new Error('No permanent-links protocol handler.');
      }
      // The type carries a brand no literal can satisfy; the handler reads only these three fields.
      const params = Object.fromEntries([['action', pluginId], ['key', key], ['vault', app.vault.getName()]]) as ObsidianProtocolData;
      handler(params);
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the link never opened the moved note',
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });
  await settle();
}

async function openPalette(): Promise<void> {
  await pollInObsidian({
    input: { promptSelector: PROMPT_SELECTOR },
    poll({ promptSelector }): boolean {
      return document.querySelector(promptSelector) !== null;
    },
    start({ app }): void {
      app.commands.executeCommandById('command-palette:open');
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the command palette never opened',
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Presses `Enter`, and waits until the palette is closed and the copy notice shows.
 */
async function pressEnterAndWaitForNotice(): Promise<void> {
  await evalInObsidian({
    async callback({ lib: { pressKey } }): Promise<void> {
      await pressKey({ key: 'Enter' });
    },
    vaultPath: vaultPath()
  });

  await pollInObsidian({
    input: { noticeText: COPIED_NOTICE_TEXT, promptSelector: PROMPT_SELECTOR },
    poll({ noticeText, promptSelector }): boolean {
      return document.querySelector(promptSelector) === null
        && [...document.querySelectorAll('.notice')].some((el) => el.textContent.includes(noticeText));
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the copy notice never showed',
    until: (isShown: boolean): boolean => isShown,
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Reads the staged note's text before the film moves it, so {@link resetNote} can put it back.
 *
 * @returns The note's text.
 */
async function readOriginalContent(): Promise<string> {
  return await evalInObsidian({
    async callback({ app, originalPath }): Promise<string> {
      const note = app.vault.getFileByPath(originalPath);
      if (!note) {
        throw new Error('The staged note is missing.');
      }
      return await app.vault.read(note);
    },
    input: { originalPath: ORIGINAL_PATH },
    vaultPath: vaultPath()
  });
}

/**
 * Puts the note back where it started, removes the folders the move made, and opens it in a fresh tab, with the
 * explorer as the first frame shows it.
 *
 * A fresh tab, with the others closed, leaves no lit back arrow in the view header, so the last frame equals the first.
 *
 * @param originalContent - The note's text before the film moved it.
 */
async function resetNote(originalContent: string): Promise<void> {
  await pollInObsidian({
    input: { content: originalContent, movedFolder: MOVED_FOLDER, movedPath: MOVED_PATH, originalPath: ORIGINAL_PATH },
    poll({ app, originalPath }): boolean {
      return app.workspace.getActiveFile()?.path === originalPath && !!app.workspace.getMostRecentLeaf()?.view.containerEl.querySelector('.metadata-container');
    },
    async start({ app, content, movedFolder, movedPath, originalPath }): Promise<void> {
      const moved = app.vault.getFileByPath(movedPath);
      if (moved) {
        await app.fileManager.renameFile(moved, originalPath);
        // The moves rewrite the note's relative link, which changes its character count in the status bar.
        await app.vault.modify(moved, content);
      }
      const trips = app.vault.getFolderByPath(`${movedFolder}/Trips`);
      if (trips) {
        await app.vault.delete(trips, true);
      }

      const oldLeaves = app.workspace.getLeavesOfType('markdown');
      const leaf = app.workspace.getLeaf('tab');
      for (const oldLeaf of oldLeaves) {
        // A markdown leaf's view is a `MarkdownView`, whose class the closure cannot import.
        await (oldLeaf.view as MarkdownView).save();
        oldLeaf.detach();
      }
      await leaf.setViewState({ active: true, state: { file: originalPath, mode: 'source', source: false }, type: 'markdown' });
      app.workspace.activeEditor?.editor?.blur();
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: 'the staged note never opened at its first place',
    until: (isOpen: boolean): boolean => isOpen,
    vaultPath: vaultPath()
  });
  await showExplorer([MOVED_FOLDER]);
  await clearNotices();
}

async function settle(): Promise<void> {
  await evalInObsidian({
    async callback({ settleDelayInMilliseconds }): Promise<void> {
      await sleep(settleDelayInMilliseconds);
    },
    input: { settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS },
    vaultPath: vaultPath()
  });
}

async function shoot(): Promise<Uint8Array> {
  const bytes = await captureObsidianScreenshot({
    heightInPixels: HEIGHT_IN_PIXELS,
    vaultPath: vaultPath(),
    widthInPixels: WIDTH_IN_PIXELS
  });

  expect(readPngDimensions(bytes)).toStrictEqual({
    heightInPixels: HEIGHT_IN_PIXELS,
    widthInPixels: WIDTH_IN_PIXELS
  });

  return bytes;
}

/**
 * Expands `Materials` and the given folders, collapses every other one, and shows the explorer scrolled to the top.
 *
 * @param expandedFolderPaths - The folders to expand besides `Materials`.
 */
async function showExplorer(expandedFolderPaths: readonly string[]): Promise<void> {
  await evalInObsidian({
    async callback({ app, expandedFolderPaths: expanded }): Promise<void> {
      const leaf = app.workspace.getLeavesOfType('file-explorer')[0];
      if (!leaf) {
        throw new Error('No File explorer leaf.');
      }
      await leaf.loadIfDeferred();
      app.workspace.leftSplit.expand();
      await app.workspace.revealLeaf(leaf);
      const view = leaf.view as FileExplorerView;
      const expandedPaths = new Set(['Materials', ...expanded]);
      for (const item of Object.values(view.fileItems)) {
        if ('vChildren' in item && item.file.path !== '/') {
          await item.setCollapsed(!expandedPaths.has(item.file.path));
        }
      }
      view.containerEl.querySelector('.nav-files-container')?.scrollTo({ top: 0 });
    },
    input: { expandedFolderPaths },
    vaultPath: vaultPath()
  });
  await settle();
}

/**
 * Presses the text into the focused field, one trusted key at a time.
 *
 * @param text - What to type.
 */
async function typeKeys(text: string): Promise<void> {
  await evalInObsidian({
    async callback({ lib: { pressKey }, text: keys }): Promise<void> {
      // Sequential on purpose: keystrokes are ordered, and pressing them in parallel would race the field.
      for (const character of keys) {
        await pressKey({ key: character });
      }
    },
    input: { text },
    vaultPath: vaultPath()
  });
}

function vaultPath(): string {
  return getTemporaryVault().path;
}

/**
 * Waits until the palette highlights a row with the given text.
 *
 * @param expectedRow - The text the highlighted row must carry.
 */
async function waitForSelectedRow(expectedRow: string): Promise<void> {
  await pollInObsidian({
    input: { promptSelector: PROMPT_SELECTOR, selectedRowSelector: SELECTED_ROW_SELECTOR },
    poll({ promptSelector, selectedRowSelector }): string {
      return document.querySelector(`${promptSelector} ${selectedRowSelector}`)?.textContent ?? '';
    },
    timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS,
    timeoutMessage: `the palette never highlighted ${expectedRow}`,
    until: (row: string): boolean => row.includes(expectedRow),
    vaultPath: vaultPath()
  });
  await settle();
}
