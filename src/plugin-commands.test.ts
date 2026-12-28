import type { PluginApiDeclaration } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import type {
  DataAdapter,
  PluginManifest,
  TFile
} from 'obsidian';

import { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import { FILE_SYSTEM_TIMEOUT_MESSAGE } from '@mnaoumov/obsidian-lib/file-system-timeout';
import { confirm } from '@mnaoumov/obsidian-lib/modals/confirm';
import { prompt } from '@mnaoumov/obsidian-lib/modals/prompt';
import { selectItem } from '@mnaoumov/obsidian-lib/modals/select-item';
import { SettingEx } from '@mnaoumov/obsidian-lib/setting-ex';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  App,
  MarkdownView,
  Menu,
  MenuItem
} from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PermanentLinksApi } from '../api.d.ts';
import type { KeyService } from './keys/key-service.ts';

import { resolveKeyEdit } from './keys/key-edit-modal.ts';
import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettingsTab } from './plugin-settings-tab.ts';
import { Plugin } from './plugin.ts';

vi.mock('@mnaoumov/obsidian-lib/modals/prompt', () => ({ prompt: vi.fn() }));
vi.mock('@mnaoumov/obsidian-lib/modals/confirm', () => ({ confirm: vi.fn() }));
vi.mock('@mnaoumov/obsidian-lib/modals/select-item', () => ({ selectItem: vi.fn() }));
vi.mock('./keys/key-edit-modal.ts', () => ({ resolveKeyEdit: vi.fn() }));

// Export spies need the module object rather than individual function bindings.
const vaultNavigation = await import('./keys/vault-navigation.ts');

interface PluginInternals {
  readonly copyLink: (file: TFile, settings: PluginSettingsComponent) => Promise<void>;
  readonly copyLinks: (files: TFile[], settings: PluginSettingsComponent) => Promise<void>;
  readonly getKeyService: () => KeyService;
  readonly getPluginApis: () => PluginApiDeclaration<PermanentLinksApi>[];
  readonly initializeKeys: (settings: PluginSettingsComponent) => Promise<void>;
  readonly keyFolder: (folder: import('obsidian').TFolder) => Promise<void>;
  readonly keyNewFile: (path: string, service: KeyService) => Promise<void>;
  readonly manageTombstones: () => Promise<void>;
  readonly openPermanentLink: (params: Partial<import('obsidian').ObsidianProtocolData>, settings: PluginSettingsComponent) => Promise<void>;
  readonly pluginSettingsComponent: PluginSettingsComponent;
  readonly removeKey: (file: TFile) => Promise<void>;
  readonly requireFile: (path: string) => TFile;
  readonly resolveMissingPath: (path: string, query?: Partial<import('obsidian').ObsidianProtocolData>) => Promise<void>;
  readonly setKey: (file: TFile) => Promise<void>;
}

const MANIFEST: PluginManifest = { author: 'test', description: 'test', id: 'permanent-links', minAppVersion: '1.14.4', name: 'Permanent Links', version: '0.0.0' };
const STORE_SUFFIX = '/plugins/permanent-links/keys.json';
// The tests write several files through the mock vault, which takes over 5 s on a loaded machine.
const TEST_TIMEOUT_IN_MILLISECONDS = 30_000;

async function createFixture(data?: unknown): Promise<PluginFixture> {
  const mockApp = App.createConfigured__();
  const app = mockApp.asOriginalType__();
  app.internalPlugins = castTo<typeof app.internalPlugins>({ getPluginById: () => null });
  // The mocks do not provide `initialized`, `isCacheClean` or `onCleanCache` yet; the mock vault has no pending indexing, so its cache is ready and clean.
  app.metadataCache.initialized = true;
  app.metadataCache.isCacheClean = (): boolean => true;
  app.metadataCache.onCleanCache = (callback): void => {
    callback();
  };
  const file = await app.vault.create('note.md', 'Body\n');
  await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins`);
  await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins/permanent-links`);
  const plugin = new Plugin(app, MANIFEST);
  if (data !== undefined) {
    vi.spyOn(plugin, 'loadData').mockResolvedValue(data);
  }
  const internals = castTo<PluginInternals>(plugin);
  const commands = vi.spyOn(plugin, 'addCommand');
  mockApp.workspace.setLayoutReady__();
  await plugin.onload();
  await vi.waitFor(() => {
    expect(commands.mock.calls.some(([command]) => command.id === 'copy-permanent-link')).toBe(true);
  });
  const api = ensureNonNullable(internals.getPluginApis()[0]).api;
  return { api, app, commands, file, internals, mockApp, plugin };
}

function flattenMenuItems(menu: Menu): MenuItem[] {
  return menu.menuItems__.flatMap((item) => [item, ...(item.submenu ? flattenMenuItems(item.submenu) : [])]);
}

function getFileMenuTitles(app: PluginFixture['app'], file: TFile): string[] {
  const menu = Menu.create2__();
  app.workspace.trigger('file-menu', menu, file, 'file-explorer');
  return flattenMenuItems(menu).map((item) => typeof item.title__ === 'string' ? item.title__ : item.title__.textContent);
}

/**
 * Waits for the last command the plugin registers, so every earlier one has its menu items.
 *
 * @param commands - The spy on the command registration.
 */
async function waitForLastCommand(commands: PluginFixture['commands']): Promise<void> {
  await vi.waitFor(() => {
    expect(commands.mock.calls.some(([command]) => command.id === 'manage-deleted-keys')).toBe(true);
  });
}

describe('plugin key commands', { timeout: TEST_TIMEOUT_IN_MILLISECONDS }, () => {
  it('trusts a moved-folder answer, forwards the triggering link and reuses persisted forwarding', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    await app.vault.createFolder('gone');
    const first = await app.vault.create('gone/first.md', 'Body');
    const second = await app.vault.create('gone/second.pdf', 'Data');
    await api.addKey(first, 'first');
    await api.addKey(first, 'alias');
    await api.addKey(second, 'second');
    await api.addKey(file, 'live');
    const folder = ensureNonNullable(app.vault.getFolderByPath('gone'));
    await app.fileManager.trashFile(folder);
    await vi.waitFor(() => {
      expect(internals.getKeyService().listTombstones()).toHaveLength(3);
    });
    vi.spyOn(vaultNavigation, 'listVaults').mockReturnValue([{ name: 'Other', path: '/Other' }, { name: app.vault.getName(), path: '/Current' }]);
    const open = vi.spyOn(vaultNavigation, 'openVaultUri').mockImplementation(() => undefined);
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    vi.mocked(selectItem).mockResolvedValueOnce('I moved folder gone to another vault').mockResolvedValueOnce({ name: 'Other', path: '/Other' });
    await internals.resolveMissingPath('gone/first.md', { heading: 'Title', key: 'first' });
    expect(internals.getKeyService().lookup('alias')?.forwardVault).toBe('Other');
    expect(internals.getKeyService().lookup('second')?.forwardVault).toBe('Other');
    expect(api.resolve('live')).toBe(file);
    expect(open).toHaveBeenCalledWith(app, expect.stringContaining('heading=Title'));
    const destinationPicker = ensureNonNullable(vi.mocked(selectItem).mock.calls.at(-1)?.[0]);
    expect(destinationPicker.itemTextFunction({ name: 'Other', path: '/Other' })).toContain('/Other');
    expect(destinationPicker.itemTextFunction({ name: 'Choose', path: '' })).toBe('Choose');
    expect(destinationPicker.items).not.toContainEqual({ name: app.vault.getName(), path: '/Current' });
    await internals.openPermanentLink({ key: 'first' }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenCalledTimes(2);
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('obsidian://'), { buttons: [expect.objectContaining({ text: 'Copy new link' })], isPermanent: false });
    plugin.unload();
  });

  it('supports vault and folder cancellation, folder selection and unavailable navigation', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    await api.addKey(file, 'note');
    await app.fileManager.trashFile(file);
    await vi.waitFor(() => {
      expect(internals.getKeyService().listTombstones()).toHaveLength(1);
    });
    const list = vi.spyOn(vaultNavigation, 'listVaults').mockReturnValue([]);
    const pick = vi.spyOn(vaultNavigation, 'pickVaultFolder').mockResolvedValue(null);
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const choice = 'I moved file note.md to another vault';
    vi.mocked(selectItem).mockResolvedValueOnce(choice).mockResolvedValueOnce(null);
    await internals.resolveMissingPath('note.md');
    expect(pick).not.toHaveBeenCalled();
    vi.mocked(selectItem).mockResolvedValueOnce(choice).mockResolvedValueOnce({ name: 'Choose', path: '' });
    await internals.resolveMissingPath('note.md');
    expect(pick).toHaveBeenCalledTimes(1);
    pick.mockResolvedValue({ name: 'Chosen', path: '/Chosen' });
    vi.mocked(selectItem).mockResolvedValueOnce(choice).mockResolvedValueOnce({ name: 'Choose', path: '' });
    await internals.resolveMissingPath('note.md');
    expect(internals.getKeyService().lookup('note')?.forwardVault).toBe('Chosen');
    pick.mockResolvedValue({ name: app.vault.getName(), path: '/Current' });
    vi.mocked(selectItem).mockResolvedValueOnce(choice).mockResolvedValueOnce({ name: 'Choose', path: '' });
    await internals.resolveMissingPath('note.md');
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('Choose a different'));
    list.mockImplementation(() => {
      throw new Error('Unavailable');
    });
    vi.mocked(selectItem).mockResolvedValueOnce(choice);
    await internals.resolveMissingPath('note.md');
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('Could not select'));
    plugin.unload();
  });

  it('offers correction on a tombstone notice and copies the replacement URI from forwarding notices', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    await api.addKey(file, 'note');
    await app.fileManager.trashFile(file);
    await vi.waitFor(() => {
      expect(internals.getKeyService().listTombstones()).toHaveLength(1);
    });
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice').mockImplementation(() => castTo<ReturnType<PluginNoticeComponent['showNotice']>>({}));
    await internals.openPermanentLink({ key: 'note' }, internals.pluginSettingsComponent);
    vi.mocked(selectItem).mockResolvedValueOnce(null);
    await clickNoticeButton(notice, 'Correct location');
    await vi.waitFor(() => {
      expect(selectItem).toHaveBeenCalled();
    });
    await internals.getKeyService().forwardPath('note.md', 'Unregistered');
    vi.spyOn(vaultNavigation, 'listVaults').mockReturnValue([]);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await internals.openPermanentLink({ key: 'note' }, internals.pluginSettingsComponent);
    expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('not registered'), { buttons: [expect.objectContaining({ text: 'Copy new link' })], isPermanent: true });
    await clickNoticeButton(notice, 'Copy new link');
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('vault=Unregistered'));
    });
    expect(notice).toHaveBeenCalledWith('New permanent link copied.');
    plugin.unload();
  });

  it('publishes the merge API and preserves transferred keys through metadata events', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const target = await app.vault.create('target.md', 'Target body');
    await api.addKey(file, 'source');
    await api.addKey(target, 'primary');
    await api.moveKeys(file, target);
    await internals.getKeyService().reconcile();
    expect(api.getKeys(file)).toEqual([]);
    expect(api.getKeys(target)).toEqual(['primary', 'source']);
    expect(api.resolve('source')).toBe(target);
    expect(ensureNonNullable(internals.getPluginApis()[0]).apiVersion).toBe('1.1.0');
    plugin.unload();
  });

  afterEach(() => vi.restoreAllMocks());

  it('wires duplicate notices, edit decisions and atomic acceptance receipts', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    await api.addKey(file, 'A');
    await app.vault.create('copy.md', '---\nkeys: [A, own]\n---\nCopy body');
    await vi.waitFor(() => {
      expect(notice).toHaveBeenCalledWith(expect.stringContaining('copy.md'));
    });
    vi.mocked(resolveKeyEdit).mockResolvedValueOnce('redirect');
    await app.fileManager.processFrontMatter(file, (frontmatter) => {
      Object.defineProperty(frontmatter, 'keys', { configurable: true, enumerable: true, value: ['B'], writable: true });
    });
    await vi.waitFor(() => {
      expect(api.getKeys(file)).toEqual(['B', 'A']);
    });
    expect(resolveKeyEdit).toHaveBeenCalledWith(app, 'note.md', ['A'], ['B']);
    await internals.getKeyService().reconcile(['note.md']);
    expect(resolveKeyEdit).toHaveBeenCalledTimes(1);
    plugin.unload();
  });

  it('registers a resolver and opens notes and attachments using their current paths', async () => {
    const registration = vi.spyOn(Plugin.prototype, 'registerObsidianProtocolHandler');
    const { api, app, file, internals, plugin } = await createFixture();
    const open = vi.spyOn(app.workspace, 'openLinkText').mockResolvedValue(undefined);
    vi.spyOn(app.vault, 'getName').mockReturnValue('Vault');
    await api.addKey(file, 'note');
    const handler = ensureNonNullable(registration.mock.calls.find(([action]) => action === 'permanent-links')?.[1]);
    handler(castTo<import('obsidian').ObsidianProtocolData>({ action: 'permanent-links', key: 'note' }));
    await vi.waitFor(() => {
      expect(open).toHaveBeenCalledWith('note.md', '', false);
    });
    await internals.openPermanentLink({ heading: 'Title', key: 'note', openmode: 'tab' }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenLastCalledWith('note.md#Title', '', true);
    await internals.openPermanentLink({ block: 'block', key: 'note' }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenLastCalledWith('note.md#^block', '', false);
    const attachment = await app.vault.create('image.png', 'data');
    await api.addKey(attachment, 'image');
    await internals.openPermanentLink({ key: 'image' }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenLastCalledWith('image.png', '', false);
    expect(internals.pluginSettingsComponent.settings.shouldResolveUniqueFileNames).toBe(false);
    await internals.openPermanentLink({ key: 'unknown' }, internals.pluginSettingsComponent);
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldResolveUniqueFileNames = true;
    });
    await internals.openPermanentLink({ key: 'unknown', vault: app.vault.getName() }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenLastCalledWith('image.png', '', false);
    await internals.openPermanentLink({ key: 'image' }, internals.pluginSettingsComponent);
    expect(open).toHaveBeenLastCalledWith('image.png', '', false);
    const getFile = app.vault.getFileByPath.bind(app.vault);
    vi.spyOn(app.vault, 'getFileByPath').mockImplementation((path) => path === 'image.png' ? null : getFile(path));
    vi.mocked(selectItem).mockResolvedValueOnce(null);
    await internals.openPermanentLink({ key: 'image' }, internals.pluginSettingsComponent);
    expect(vi.mocked(selectItem).mock.lastCall?.[0].placeholder).toContain('image.png');
    plugin.unload();
  });

  it('queues links received before layout readiness', async () => {
    const mockApp = App.createConfigured__();
    const app = mockApp.asOriginalType__();
    app.internalPlugins = castTo<typeof app.internalPlugins>({ getPluginById: () => null });
    await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins`);
    await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins/permanent-links`);
    const plugin = new Plugin(app, MANIFEST);
    const internals = castTo<PluginInternals>(plugin);
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    await plugin.onload();
    await internals.openPermanentLink({ key: 'note' }, internals.pluginSettingsComponent);
    expect(notice).not.toHaveBeenCalled();
    mockApp.workspace.setLayoutReady__();
    await vi.waitFor(() => {
      expect(notice).toHaveBeenCalledWith('Unknown permanent key: note');
    });
    plugin.unload();
  });

  it('lists deleted keys, supports cancellation and confirmation, and runs the purge command', async () => {
    const { api, app, commands, file, internals, plugin } = await createFixture();
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    await internals.manageTombstones();
    expect(notice).toHaveBeenCalledWith('There are no deleted permanent keys.');
    await api.addKey(file, 'note');
    await app.fileManager.trashFile(file);
    await vi.waitFor(() => {
      expect(internals.getKeyService().listTombstones()).toHaveLength(1);
    });
    const entry = ensureNonNullable(internals.getKeyService().lookup('note'));
    vi.mocked(selectItem).mockResolvedValueOnce(null);
    await internals.manageTombstones();
    expect(internals.getKeyService().lookup('note')).toEqual(entry);
    const selection = ensureNonNullable(vi.mocked(selectItem).mock.lastCall?.[0]);
    expect(selection.itemTextFunction(entry)).toContain('note.md');
    expect(selection.itemTextFunction({ key: 'key', path: 'path' })).toContain('path');
    vi.mocked(selectItem).mockResolvedValueOnce(entry);
    vi.mocked(confirm).mockResolvedValueOnce(false);
    await internals.manageTombstones();
    expect(internals.getKeyService().lookup('note')).toEqual(entry);
    vi.mocked(selectItem).mockResolvedValueOnce(entry);
    vi.mocked(confirm).mockResolvedValueOnce(true);
    const command = ensureNonNullable(commands.mock.calls.find(([value]) => value.id === 'manage-deleted-keys')?.[0]);
    command.checkCallback?.(false);
    await vi.waitFor(() => {
      expect(internals.getKeyService().lookup('note')).toBeNull();
    });
    plugin.unload();
  });

  it('revives restored files and records a confirmed missing folder without changing other entries', async () => {
    const { api, app, internals, plugin } = await createFixture();
    const attachment = await app.vault.create('restore.pdf', 'data');
    await api.addKey(attachment, 'restore');
    await app.fileManager.trashFile(attachment);
    await vi.waitFor(() => {
      expect(internals.getKeyService().listTombstones()).toHaveLength(1);
    });
    const restored = await app.vault.create('restore.pdf', 'data');
    await vi.waitFor(() => {
      expect(api.resolve('restore')).toBe(restored);
    });
    await app.vault.createFolder('exists');
    vi.mocked(selectItem).mockResolvedValueOnce(null).mockResolvedValueOnce('I don\'t know');
    await internals.resolveMissingPath('exists/gone.pdf');
    await internals.resolveMissingPath('root.pdf');
    expect(api.resolve('restore')).toBe(restored);
    vi.mocked(selectItem).mockResolvedValueOnce('I removed folder exists/missing');
    await internals.resolveMissingPath('exists/missing/deeper/gone.pdf');
    const selection = ensureNonNullable(vi.mocked(selectItem).mock.lastCall?.[0]);
    expect(selection.items).toContain('I removed folder exists/missing');
    expect(selection.itemTextFunction('choice')).toBe('choice');
    vi.mocked(selectItem).mockResolvedValueOnce('I removed file exists/gone.pdf');
    await internals.resolveMissingPath('exists/gone.pdf');
    expect(api.resolve('restore')).toBe(restored);
    plugin.unload();
  });

  it('registers file commands, stores note keys and publishes the read/assign API', async () => {
    const { api, app, commands, file, internals, plugin } = await createFixture();
    expect(commands.mock.calls.map(([command]) => command.id)).toEqual(expect.arrayContaining(['copy-permanent-link', 'set-key', 'remove-key', 'report-bug']));
    expect(api.resolve('unknown')).toBeNull();
    await api.addKey(file, 'Readable');
    expect(api.getKeys(file)).toEqual(['Readable']);
    expect(api.resolve('READABLE')).toBe(file);
    expect(await api.assignKey(file)).toBe('Readable');
    expect(await app.vault.read(file)).toContain('- Readable');
    expect(JSON.parse(await app.vault.adapter.read(app.vault.configDir + STORE_SUFFIX))).toEqual([{ key: 'Readable', path: 'note.md' }]);
    expect(() => internals.requireFile('gone.md')).toThrow('no longer exists');
    plugin.unload();
  });

  it('copies an encoded URI, reuses the first key and honours the redirector base URL', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await api.addKey(file, '文字');
    await internals.copyLink(file, internals.pluginSettingsComponent);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('&key=%E6%96%87%E5%AD%97'));
    expect(api.getKeys(file)).toEqual(['文字']);
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.redirectorBaseUrl = 'https://links.example.com/open';
    });
    await internals.copyLink(file, internals.pluginSettingsComponent);
    expect(writeText).toHaveBeenLastCalledWith(`https://links.example.com/open?vault=${encodeURIComponent(app.vault.getName())}&key=%E6%96%87%E5%AD%97`);
    expect(notice).toHaveBeenLastCalledWith('Permanent link copied.');
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.redirectorBaseUrl = 'links.example.com';
    });
    await internals.copyLink(file, internals.pluginSettingsComponent);
    expect(writeText).toHaveBeenLastCalledWith(expect.stringMatching(/^obsidian:\/\/permanent-links\?/u));
    expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('redirector base URL'));
    plugin.unload();
  });

  it('validates a typed key, handles cancellation and adds an alias', async () => {
    const { api, file, internals, plugin } = await createFixture();
    vi.mocked(prompt).mockResolvedValueOnce(null).mockResolvedValueOnce('Readable');
    await internals.setKey(file);
    expect(api.getKeys(file)).toEqual([]);
    const validator = ensureNonNullable(vi.mocked(prompt).mock.calls[0]?.[0].valueValidator);
    expect(validator('bad key')).toContain('A key must contain');
    expect(validator('valid')).toBe('');
    await internals.setKey(file);
    expect(api.getKeys(file)).toEqual(['Readable']);
    plugin.unload();
  });

  it('requires confirmation, selects among aliases, and allows cancellation', async () => {
    const { api, file, internals, plugin } = await createFixture();
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    await internals.removeKey(file);
    expect(notice).toHaveBeenCalledWith('This file has no permanent keys.');
    await api.addKey(file, 'first');
    vi.mocked(confirm).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await internals.removeKey(file);
    expect(api.getKeys(file)).toEqual(['first']);
    await internals.removeKey(file);
    expect(api.getKeys(file)).toEqual([]);
    expect(await appRead(file, plugin)).not.toContain('first');
    await api.addKey(file, 'one');
    await api.addKey(file, 'two');
    vi.mocked(selectItem).mockResolvedValueOnce(null).mockResolvedValueOnce('two');
    await internals.removeKey(file);
    expect(api.getKeys(file)).toEqual(['one', 'two']);
    vi.mocked(confirm).mockResolvedValueOnce(true);
    await internals.removeKey(file);
    expect(api.getKeys(file)).toEqual(['one']);
    const selection = ensureNonNullable(vi.mocked(selectItem).mock.calls[0]?.[0]);
    expect(selection.itemTextFunction('one')).toBe('one');
    plugin.unload();
  });

  it('reloads the separate store and tracks attachment renames', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const attachment = await app.vault.create('report.pdf', 'data');
    await api.addKey(attachment, 'report');
    await app.vault.rename(attachment, 'renamed.pdf');
    await vi.waitFor(() => {
      expect(api.resolve('report')?.path).toBe('renamed.pdf');
    });
    expect(await app.vault.read(attachment)).toBe('data');
    await internals.initializeKeys(internals.pluginSettingsComponent);
    expect(api.resolve('report')?.path).toBe('renamed.pdf');
    await api.addKey(file, 'note');
    await app.fileManager.trashFile(file);
    expect(api.resolve('note')).toBeNull();
    plugin.unload();
  });

  it('rejects access before initialization and an empty property setting', async () => {
    const app = App.createConfigured__().asOriginalType__();
    const plugin = new Plugin(app, MANIFEST);
    const internals = castTo<PluginInternals>(plugin);
    expect(() => internals.getKeyService()).toThrow('not ready');
    await plugin.onload();
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.keyPropertyName = ' ';
    });
    await expect(internals.initializeKeys(internals.pluginSettingsComponent)).rejects.toThrow('must not be empty');
    plugin.unload();
  });

  it('copies permanent links of a multi-file selection as one Markdown list in selection order', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const attachment = await app.vault.create('report.pdf', 'data');
    await api.addKey(file, 'existing');
    const folder = await app.vault.createFolder('folder');

    const folderMenu = Menu.create2__();
    const folderAddItem = vi.spyOn(folderMenu, 'addItem');
    app.workspace.trigger('files-menu', folderMenu, [attachment, folder], 'file-explorer');
    expect(folderAddItem).not.toHaveBeenCalled();

    const menu = Menu.create2__();
    const addItem = vi.spyOn(menu, 'addItem');
    app.workspace.trigger('files-menu', menu, [attachment, file], 'file-explorer');
    expect(addItem).toHaveBeenCalled();
    const copyItem = ensureNonNullable(flattenMenuItems(menu).find((item) => item.title__ === 'Copy permanent link'));
    ensureNonNullable(copyItem.onClick__)(new MouseEvent('click'));
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalled();
    });
    const attachmentKey = ensureNonNullable(api.getKeys(attachment)[0]);
    const vault = encodeURIComponent(app.vault.getName());
    expect(writeText).toHaveBeenLastCalledWith(
      `- [report.pdf](obsidian://permanent-links?vault=${vault}&key=${attachmentKey})\n- [note](obsidian://permanent-links?vault=${vault}&key=existing)`
    );
    expect(notice).toHaveBeenLastCalledWith('Permanent links of 2 files copied.');

    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.redirectorBaseUrl = 'links.example.com';
    });
    await internals.copyLinks([file], internals.pluginSettingsComponent);
    expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('copied as obsidian:// links'));
    plugin.unload();
  });

  it('runs the registered commands against the active file', async () => {
    const { api, app, commands, file, plugin } = await createFixture();
    vi.spyOn(app.workspace, 'getActiveFile').mockReturnValue(file);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const copy = ensureNonNullable(commands.mock.calls.find(([command]) => command.id === 'copy-permanent-link')?.[0]);
    copy.checkCallback?.(false);
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalled();
    });
    vi.mocked(prompt).mockResolvedValueOnce('alias');
    const set = ensureNonNullable(commands.mock.calls.find(([command]) => command.id === 'set-key')?.[0]);
    set.checkCallback?.(false);
    await vi.waitFor(() => {
      expect(api.getKeys(file)).toContain('alias');
    });
    vi.mocked(selectItem).mockResolvedValueOnce('alias');
    vi.mocked(confirm).mockResolvedValueOnce(true);
    const remove = ensureNonNullable(commands.mock.calls.find(([command]) => command.id === 'remove-key')?.[0]);
    remove.checkCallback?.(false);
    await vi.waitFor(() => {
      expect(api.getKeys(file)).not.toContain('alias');
    });
    plugin.unload();
  });

  it('reconciles the changed note from the metadata cache', async () => {
    const { api, app, file, mockApp, plugin } = await createFixture();
    vi.spyOn(app.metadataCache, 'getFileCache').mockReturnValue({ frontmatter: { keys: ['from-frontmatter'] } });
    mockApp.metadataCache.trigger('changed', file, '', {});
    await vi.waitFor(() => {
      expect(api.getKeys(file)).toEqual(['from-frontmatter']);
    });
    plugin.unload();
  });

  it('mirrors keys into aliases only while the setting is on', async () => {
    const { api, app, file, internals, mockApp, plugin } = await createFixture();
    await api.addKey(file, 'before');
    expect(await app.vault.read(file)).not.toContain('aliases');
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldMirrorKeysToAliases = true;
    });
    await api.addKey(file, 'after');
    expect(await app.vault.read(file)).toMatch(/aliases:\n {2}- before\n {2}- after/u);
    const write = vi.spyOn(app.fileManager, 'processFrontMatter');
    vi.spyOn(app.metadataCache, 'getFileCache').mockReturnValue({ frontmatter: { 'aliases': ['before'], 'keys': ['before', 'after'], 'keys-accepted': ['before', 'after'] } });
    mockApp.metadataCache.trigger('changed', file, '', {});
    await vi.waitFor(() => {
      expect(write).toHaveBeenCalledTimes(1);
    });
    plugin.unload();
  });

  it('retains a frontmatter change arriving while startup persistence is pending', async () => {
    const mockApp = App.createConfigured__();
    const app = mockApp.asOriginalType__();
    app.internalPlugins = castTo<typeof app.internalPlugins>({ getPluginById: () => null });
    const file = await app.vault.create('startup.md', 'Body');
    await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins`);
    await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins/permanent-links`);
    const plugin = new Plugin(app, MANIFEST);
    const internals = castTo<PluginInternals>(plugin);
    await plugin.onload();
    let release: (() => void) | undefined;
    const writing = new Promise<void>((resolve) => {
      release = resolve;
    });
    const write = app.vault.adapter.write.bind(app.vault.adapter);
    const writeSpy = vi.spyOn(app.vault.adapter, 'write').mockImplementationOnce(async (path, data) => {
      await writing;
      await write(path, data);
    });
    const initialization = internals.initializeKeys(internals.pluginSettingsComponent);
    await vi.waitFor(() => {
      expect(writeSpy).toHaveBeenCalled();
    });
    vi.spyOn(app.metadataCache, 'getFileCache').mockReturnValue({ frontmatter: { keys: ['during-startup'] } });
    mockApp.metadataCache.trigger('changed', file, '', {});
    ensureNonNullable(release)();
    await initialization;
    await vi.waitFor(() => {
      expect(internals.getKeyService().getKeys(file.path)).toEqual(['during-startup']);
    });
    plugin.unload();
  });

  it('refuses malformed frontmatter instead of overwriting it', async () => {
    const { api, app, file, plugin } = await createFixture();
    vi.spyOn(app.fileManager, 'processFrontMatter').mockImplementation(async (_file, action) => {
      await noopAsync();
      action(null);
    });
    await expect(api.addKey(file, 'key')).rejects.toThrow('Frontmatter must be an object');
    expect(api.getKeys(file)).toEqual([]);
    plugin.unload();
  });

  it('renders and binds the configurable frontmatter property', async () => {
    const { internals, plugin } = await createFixture();
    const tab = new PluginSettingsTab({ plugin, pluginSettingsComponent: internals.pluginSettingsComponent });
    const bind = vi.spyOn(tab, 'bind').mockImplementation((params) => params.valueComponent);
    const definitions = tab.getSettingDefinitions();
    for (const definition of definitions) {
      if ('render' in definition) {
        definition.render(new SettingEx(tab.containerEl), castTo<import('obsidian').SettingGroup>(null));
      }
    }
    expect(bind.mock.calls.map(([params]) => params.propertyName)).toEqual([
      'keyFormat',
      'keyPropertyName',
      'redirectorBaseUrl',
      'shouldKeyFilesAutomatically',
      'shouldMirrorKeysToAliases',
      'shouldResolveUniqueFileNames'
    ]);
    expect(definitions).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Key property name' })]));
    plugin.unload();
  });
});

describe('command switches', { timeout: TEST_TIMEOUT_IN_MILLISECONDS }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the context-menu and palette commands in the settings tab once the keys are ready', async () => {
    const addSettingTab = vi.spyOn(Plugin.prototype, 'addSettingTab');
    const refresh = vi.spyOn(PluginSettingsTab.prototype, 'refresh');
    const { plugin } = await createFixture();
    await vi.waitFor(() => {
      expect(refresh).toHaveBeenCalled();
    });
    const tab = ensureNonNullable(addSettingTab.mock.calls[0])[0];
    const definitions = JSON.stringify(tab.getSettingDefinitions());
    for (const name of ['Copy permanent link', 'Copy permanent link to heading or block', 'Key every file in folder', 'List and purge deleted keys', 'Remove key', 'Set key']) {
      expect(definitions).toContain(name);
    }
    plugin.unload();
  });

  it('offers every key command in the menu of one file', async () => {
    const { app, commands, file, plugin } = await createFixture();
    await waitForLastCommand(commands);
    const titles = getFileMenuTitles(app, file);
    for (const name of ['Copy permanent link', 'Set key', 'Remove key']) {
      expect(titles).toContain(name);
    }
    plugin.unload();
  });

  it('drops a hidden command from the file menu and keeps it in the palette', async () => {
    const { app, commands, file, plugin } = await createFixture({ __obsidianLib: { commandSwitches: { hiddenCommandIds: ['set-key'] } } });
    await waitForLastCommand(commands);
    const titles = getFileMenuTitles(app, file);
    expect(titles).toContain('Copy permanent link');
    expect(titles).not.toContain('Set key');
    expect(commands.mock.calls.some(([command]) => command.id === 'set-key')).toBe(true);
    plugin.unload();
  });
});

describe('keying many files', { timeout: TEST_TIMEOUT_IN_MILLISECONDS }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('keys every unkeyed file in a folder from its context menu after confirmation', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const folder = await app.vault.createFolder('Folder');
    const note = await app.vault.create('Folder/a.md', 'Body');
    await app.vault.createFolder('Folder/deep');
    const attachment = await app.vault.create('Folder/deep/b.pdf', 'data');
    const keyed = await app.vault.create('Folder/keyed.md', 'Body');
    await api.addKey(keyed, 'kept');

    const menu = Menu.create2__();
    app.workspace.trigger('file-menu', menu, folder, 'file-explorer');
    const item = ensureNonNullable(flattenMenuItems(menu).find((value) => value.title__ === 'Key every file in folder'));
    vi.mocked(confirm).mockResolvedValueOnce(false);
    ensureNonNullable(item.onClick__)(new MouseEvent('click'));
    await vi.waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('2 files without one in folder Folder') as unknown }));
    });
    expect(api.getKeys(note)).toEqual([]);

    vi.mocked(confirm).mockResolvedValueOnce(true);
    await internals.keyFolder(folder);
    expect(api.getKeys(note)).toHaveLength(1);
    expect(api.getKeys(attachment)).toHaveLength(1);
    expect(api.getKeys(keyed)).toEqual(['kept']);
    expect(api.getKeys(file)).toEqual([]);
    expect(await app.vault.read(note)).toContain('keys:');
    expect(notice).toHaveBeenLastCalledWith('Gave permanent keys to 2 files in folder Folder.');

    await internals.keyFolder(folder);
    expect(notice).toHaveBeenLastCalledWith('Every file in folder Folder already has a permanent key.');

    vi.mocked(confirm).mockResolvedValueOnce(true);
    await internals.keyFolder(app.vault.getRoot());
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('1 file without one in the vault') as unknown }));
    expect(api.getKeys(file)).toHaveLength(1);
    plugin.unload();
  });

  it('keys every file when the setting is turned on, then every new file, resolving copied keys first', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    Object.defineProperty(plugin, 'newNoteSettleInMilliseconds', { value: 0 });
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const indexingNotice = vi.spyOn(PluginNoticeComponent.prototype, 'showNoticeAfterDelay');
    const attachment = await app.vault.create('report.pdf', 'data');
    await internals.getKeyService().reconcile();
    expect(api.getKeys(attachment)).toEqual([]);
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldKeyFilesAutomatically = true;
    });
    await vi.waitFor(() => {
      expect(notice).toHaveBeenCalledWith('Gave permanent keys to 2 files in the vault.');
    });
    expect(api.getKeys(file)).toHaveLength(1);
    expect(api.getKeys(attachment)).toHaveLength(1);
    expect(indexingNotice).toHaveBeenCalledOnce();

    const created = await app.vault.create('new.md', 'Body');
    const image = await app.vault.create('image.png', 'data');
    await vi.waitFor(() => {
      expect(api.getKeys(created)).toHaveLength(1);
      expect(api.getKeys(image)).toHaveLength(1);
    });

    const original = ensureNonNullable(api.getKeys(file)[0]);
    const copy = await app.vault.create('copy.md', `---\nkeys: [${original}]\n---\nCopy body`);
    await vi.waitFor(() => {
      expect(api.getKeys(copy)).toHaveLength(1);
    });
    expect(api.getKeys(copy)).not.toContain(original);
    expect(api.getKeys(file)).toEqual([original]);

    await app.vault.createFolder('new-folder');
    await internals.keyNewFile('missing.md', internals.getKeyService());
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.redirectorBaseUrl = 'https://links.example.com/open';
    });
    notice.mockClear();
    await internals.initializeKeys(internals.pluginSettingsComponent);
    await internals.getKeyService().reconcile();
    expect(notice).not.toHaveBeenCalledWith(expect.stringContaining('Gave permanent keys'));
    plugin.unload();
  });

  it('reports files it could not key and leaves files alone while the setting is off', async () => {
    const { api, app, file, internals, plugin } = await createFixture();
    Object.defineProperty(plugin, 'newNoteSettleInMilliseconds', { value: 0 });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const created = await app.vault.create('off.md', 'Body');
    await internals.getKeyService().reconcile();
    expect(api.getKeys(created)).toEqual([]);
    vi.spyOn(app.fileManager, 'processFrontMatter').mockRejectedValue(new Error('locked'));
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldKeyFilesAutomatically = true;
    });
    await vi.waitFor(() => {
      expect(notice).toHaveBeenCalledWith(expect.stringContaining('Gave permanent keys to 0 files in the vault. Could not key 2'));
    });
    expect(api.getKeys(file)).toEqual([]);
    await internals.pluginSettingsComponent.editAndSave((settings) => {
      settings.shouldKeyFilesAutomatically = false;
    });
    plugin.unload();
  });
});

describe('copy permanent link to heading or block', () => {
  function runCommand(fixture: PluginFixture, line: number, context: import('obsidian').MarkdownFileInfo): void {
    const command = ensureNonNullable(fixture.commands.mock.calls.find(([value]) => value.id === 'copy-permanent-link-to-heading-or-block')?.[0]);
    const editor = castTo<import('obsidian').Editor>({ getCursor: () => ({ ch: 0, line }) });
    expect(command.editorCheckCallback?.(true, editor, castTo<import('obsidian').MarkdownFileInfo>({ file: null }))).toBe(false);
    expect(command.editorCheckCallback?.(true, editor, context)).toBe(true);
    command.editorCheckCallback?.(false, editor, context);
  }

  it('copies a heading link, adds a block id, reuses it, and refuses a blank line', async () => {
    const fixture = await createFixture();
    const { app, file, plugin } = fixture;
    await app.vault.modify(file, '# Plan\n\nFirst paragraph\n\n| a |\n| - |\n| b |\n');
    const writeText = vi.fn(noopAsync);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice');
    const context = castTo<import('obsidian').MarkdownFileInfo>({ file });

    const menu = Menu.create2__();
    const addItem = vi.spyOn(menu, 'addItem');
    app.workspace.trigger('editor-menu', menu, castTo<import('obsidian').Editor>({}), context);
    expect(addItem).toHaveBeenCalled();
    runCommand(fixture, 0, context);
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(expect.stringMatching(/&key=[a-z0-9]{12}&heading=Plan$/u));
    });

    async function lineOf(text: string): Promise<number> {
      const content = await appRead(file, plugin);
      return content.split('\n').indexOf(text);
    }
    runCommand(fixture, await lineOf('First paragraph'), context);
    await vi.waitFor(async () => {
      expect(await appRead(file, plugin)).toMatch(/First paragraph \^[a-z0-9]{6}\n/u);
    });
    const blockId = ensureNonNullable(/First paragraph \^(?<id>[a-z0-9]{6})/u.exec(await appRead(file, plugin))?.groups?.['id']);
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(`&block=${blockId}$`, 'u')));
    });

    const contentWithId = await appRead(file, plugin);
    const paragraphLine = contentWithId.split('\n').findIndex((value) => value.startsWith('First paragraph'));
    runCommand(fixture, paragraphLine, context);
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(3);
    });
    expect(await appRead(file, plugin)).toBe(contentWithId);

    const tableLine = contentWithId.split('\n').indexOf('| b |');
    runCommand(fixture, tableLine, context);
    await vi.waitFor(async () => {
      expect(await appRead(file, plugin)).toMatch(/\| b \|\n\n\^[a-z0-9]{6}\n/u);
    });

    runCommand(fixture, await lineOf(''), context);
    await vi.waitFor(() => {
      expect(notice).toHaveBeenLastCalledWith('Put the cursor on a heading or a block to copy a permanent link to it.');
    });
    plugin.unload();
  });

  it('saves an open Markdown view before reading the note', async () => {
    const fixture = await createFixture();
    const { app, file, plugin } = fixture;
    await app.vault.modify(file, '# Saved\n');
    const writeText = vi.fn(noopAsync);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const view = Object.create(MarkdownView.prototype) as MarkdownView;
    const save = vi.fn(noopAsync);
    Object.defineProperties(view, { file: { value: file }, save: { value: save } });
    runCommand(fixture, 0, castTo<import('obsidian').MarkdownFileInfo>(view));
    await vi.waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(expect.stringMatching(/&heading=Saved$/u));
    });
    expect(save).toHaveBeenCalled();
    plugin.unload();
  });
});
// A failure that is not Obsidian's file-system timeout, so the store read is not retried and the load fails at once.
const LOAD_FAILURE_MESSAGE = 'EBUSY: resource busy or locked';

async function clickNoticeButton(notice: TimedOutStoreFixture['notice'], text: string): Promise<void> {
  const button = notice.mock.lastCall?.[1]?.buttons?.find((candidate) => candidate.text === text);
  await ensureNonNullable(button).onClick();
}

function getLoadFailureMessage(notice: TimedOutStoreFixture['notice']): string {
  const message = notice.mock.lastCall?.[0];
  if (typeof message !== 'string') {
    throw new TypeError('Expected the load failure notice.');
  }
  return message;
}

function hasCopyCommand(commands: TimedOutStoreFixture['commands']): boolean {
  return commands.mock.calls.some(([command]) => command.id === 'copy-permanent-link');
}

/**
 * Starts the plugin on a vault whose key store holds one attachment's key, with the store's reads failing
 * `failedReadCount` times.
 *
 * @param failedReadCount - How many reads of `keys.json` fail before one succeeds.
 * @param message - The message each failed read throws.
 * @returns The started plugin, before its keys have loaded.
 */
async function startWithFailingStore(failedReadCount: number, message: string): Promise<TimedOutStoreFixture> {
  const mockApp = App.createConfigured__();
  const app = mockApp.asOriginalType__();
  app.internalPlugins = castTo<typeof app.internalPlugins>({ getPluginById: () => null });
  app.metadataCache.initialized = true;
  app.metadataCache.isCacheClean = (): boolean => true;
  app.metadataCache.onCleanCache = (callback): void => {
    callback();
  };
  const attachment = await app.vault.create('report.pdf', 'data');
  await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins`);
  await app.vault.adapter.mkdir(`${app.vault.configDir}/plugins/permanent-links`);
  await app.vault.adapter.write(`${app.vault.configDir}${STORE_SUFFIX}`, JSON.stringify([{ key: 'report', path: 'report.pdf' }]));
  let remainingFailures = failedReadCount;
  const read = app.vault.adapter.read.bind(app.vault.adapter);
  vi.spyOn(app.vault.adapter, 'read').mockImplementation(async (path) => {
    if (path.endsWith(STORE_SUFFIX) && remainingFailures > 0) {
      remainingFailures--;
      throw new Error(message);
    }
    return await read(path);
  });
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  // Mocked, so the tests read the message and press the buttons it was called with.
  const notice = vi.spyOn(PluginNoticeComponent.prototype, 'showNotice').mockImplementation(() => castTo<ReturnType<PluginNoticeComponent['showNotice']>>({}));
  const plugin = new Plugin(app, MANIFEST);
  const commands = vi.spyOn(plugin, 'addCommand');
  mockApp.workspace.setLayoutReady__();
  await plugin.onload();
  return { app, attachment, commands, errors, internals: castTo<PluginInternals>(plugin), mockApp, notice, plugin, warnings };
}

/**
 * Starts the plugin with a key store whose reads fail `failedReadCount` times, and waits for the failed load's report.
 *
 * @param failedReadCount - How many reads of `keys.json` fail before one succeeds.
 * @returns The started plugin, before its keys have loaded.
 */
async function startWithTimedOutStore(failedReadCount: number): Promise<TimedOutStoreFixture> {
  const fixture = await startWithFailingStore(failedReadCount, LOAD_FAILURE_MESSAGE);
  await vi.waitFor(() => {
    expect(fixture.errors).toHaveBeenCalledTimes(1);
  });
  return fixture;
}

describe('plugin key loading', { timeout: TEST_TIMEOUT_IN_MILLISECONDS }, () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries a store read and write that time out once, with no notice and no error', async () => {
    const { app, attachment, commands, errors, internals, notice, plugin, warnings } = await startWithFailingStore(1, FILE_SYSTEM_TIMEOUT_MESSAGE);
    await vi.waitFor(() => {
      expect(hasCopyCommand(commands)).toBe(true);
    });
    const api = ensureNonNullable(internals.getPluginApis()[0]).api;
    expect(api.resolve('report')).toBe(attachment);
    const write = app.vault.adapter.write.bind(app.vault.adapter);
    let shouldTimeout = true;
    const writeSpy = vi.spyOn(app.vault.adapter, 'write').mockImplementation(async (path, data) => {
      if (shouldTimeout && path.endsWith(STORE_SUFFIX)) {
        shouldTimeout = false;
        throw new Error(FILE_SYSTEM_TIMEOUT_MESSAGE);
      }
      await write(path, data);
    });
    await app.vault.rename(attachment, 'renamed.pdf');
    await vi.waitFor(async () => {
      expect(JSON.parse(await app.vault.adapter.read(app.vault.configDir + STORE_SUFFIX))).toEqual([{ key: 'report', path: 'renamed.pdf' }]);
    });
    expect(writeSpy.mock.calls.filter(([path]) => path.endsWith(STORE_SUFFIX))).toHaveLength(2);
    expect(notice).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    expect(warnings).toHaveBeenCalledTimes(2);
    plugin.unload();
  });

  it('holds vault events while a failed load waits for Retry, then replays them', async () => {
    const { app, attachment, commands, errors, internals, notice, plugin } = await startWithTimedOutStore(1);
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: LOAD_FAILURE_MESSAGE }));
    const message = getLoadFailureMessage(notice);
    expect(notice).toHaveBeenLastCalledWith(message, { buttons: [expect.objectContaining({ text: 'Retry' })], isPermanent: true });
    expect(message).toContain(`Could not load the permanent keys: Error: ${LOAD_FAILURE_MESSAGE}.`);
    expect(hasCopyCommand(commands)).toBe(false);
    // The attachment's key lives only in keys.json, so this rename is lost unless the event is held.
    await app.vault.rename(attachment, 'renamed.pdf');
    const created = await app.vault.create('created.md', 'Body');
    await app.fileManager.trashFile(created);
    expect(errors).toHaveBeenCalledTimes(1);
    // The replayed rename's own store write fails once: it is reported, and the replay carries on.
    const write = app.vault.adapter.write.bind(app.vault.adapter);
    let shouldFailRenameWrite = true;
    vi.spyOn(app.vault.adapter, 'write').mockImplementation(async (path, data) => {
      if (shouldFailRenameWrite && path.endsWith(STORE_SUFFIX) && data.includes('renamed.pdf')) {
        shouldFailRenameWrite = false;
        throw new Error('rename write failed');
      }
      await write(path, data);
    });
    await clickNoticeButton(notice, 'Retry');
    await vi.waitFor(() => {
      expect(hasCopyCommand(commands)).toBe(true);
    });
    const api = ensureNonNullable(internals.getPluginApis()[0]).api;
    expect(api.resolve('report')).toBe(attachment);
    expect(attachment.path).toBe('renamed.pdf');
    expect(errors).toHaveBeenCalledTimes(2);
    expect(errors).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'rename write failed' }));
    plugin.unload();
  });

  it('never takes a locked key store for a missing one, so the stored keys are not replaced', async () => {
    const LOCKED_MESSAGE = 'EPERM: operation not permitted';
    const prototype = Object.getPrototypeOf(App.createConfigured__().asOriginalType__().vault.adapter) as DataAdapter;
    const { exists, stat } = prototype;
    // Obsidian's `exists` answers `false` for a file it may not access; only `stat` rethrows the reason.
    vi.spyOn(prototype, 'exists').mockImplementation(async function doesMockExist(this: DataAdapter, path) {
      return !path.endsWith(STORE_SUFFIX) && await exists.call(this, path);
    });
    vi.spyOn(prototype, 'stat').mockImplementation(async function mockStat(this: DataAdapter, path) {
      if (path.endsWith(STORE_SUFFIX)) {
        throw new Error(LOCKED_MESSAGE);
      }
      return await stat.call(this, path);
    });
    const { app, commands, errors, notice, plugin } = await startWithFailingStore(0, LOCKED_MESSAGE);
    await vi.waitFor(() => {
      expect(notice).toHaveBeenCalledTimes(1);
    });
    expect(getLoadFailureMessage(notice)).toContain(LOCKED_MESSAGE);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(hasCopyCommand(commands)).toBe(false);
    expect(JSON.parse(await app.vault.adapter.read(app.vault.configDir + STORE_SUFFIX))).toEqual([{ key: 'report', path: 'report.pdf' }]);
    plugin.unload();
  });

  it('reports each failed attempt once and never rethrows from the events that arrive meanwhile', async () => {
    const { app, attachment, commands, errors, internals, mockApp, notice, plugin } = await startWithTimedOutStore(Infinity);
    await app.vault.rename(attachment, 'renamed.pdf');
    mockApp.metadataCache.trigger('changed', attachment, '', {});
    await app.fileManager.trashFile(attachment);
    await app.vault.create('created.md', 'Body');
    expect(errors).toHaveBeenCalledTimes(1);
    // Opening a link retries the load; a retry that fails again is reported like the first attempt.
    await internals.openPermanentLink({ key: 'report' }, internals.pluginSettingsComponent);
    expect(errors).toHaveBeenCalledTimes(2);
    expect(errors.mock.calls.every(([error]) => error instanceof Error && error.message === LOAD_FAILURE_MESSAGE)).toBe(true);
    expect(getLoadFailureMessage(notice)).toContain('permanent links do not open');
    expect(hasCopyCommand(commands)).toBe(false);
    expect(() => internals.getKeyService()).toThrow('not ready');
    plugin.unload();
  });
});

interface PluginFixture {
  readonly api: PermanentLinksApi;
  readonly app: import('obsidian').App;
  readonly commands: import('vitest').MockInstance<Plugin['addCommand']>;
  readonly file: TFile;
  readonly internals: PluginInternals;
  readonly mockApp: App;
  readonly plugin: Plugin;
}

interface TimedOutStoreFixture {
  readonly app: import('obsidian').App;
  readonly attachment: TFile;
  readonly commands: import('vitest').MockInstance<Plugin['addCommand']>;
  readonly errors: import('vitest').MockInstance<typeof console.error>;
  readonly internals: PluginInternals;
  readonly mockApp: App;
  readonly notice: import('vitest').MockInstance<PluginNoticeComponent['showNotice']>;
  readonly plugin: Plugin;
  readonly warnings: import('vitest').MockInstance<typeof console.warn>;
}

function appRead(file: TFile, plugin: Plugin): Promise<string> {
  return plugin.app.vault.read(file);
}
// Cspell:words openmode
