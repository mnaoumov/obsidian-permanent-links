import type { PluginApiDeclaration } from '@mnaoumov/obsidian-lib/plugin/plugin-api';
import type {
  Editor,
  MarkdownFileInfo,
  ObsidianProtocolData,
  TFile,
  TFolder
} from 'obsidian';

import { OpenBugReportCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-bug-report-command-handler';
import { OpenDemoVaultCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-demo-vault-command-handler';
import { registerAsyncEvent } from '@mnaoumov/obsidian-lib/components/async-events-component';
import { CallbackLayoutReadyComponent } from '@mnaoumov/obsidian-lib/components/layout-ready-component';
import { CallbackMetadataCacheReadyComponent } from '@mnaoumov/obsidian-lib/components/metadata-cache-ready-component';
import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { PluginDataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import { retryOnFileSystemTimeout } from '@mnaoumov/obsidian-lib/file-system-timeout';
import { checkIsPlainObject } from '@mnaoumov/obsidian-lib/frontmatter';
import { getCacheSafe } from '@mnaoumov/obsidian-lib/metadata-cache';
import { confirm } from '@mnaoumov/obsidian-lib/modals/confirm';
import { prompt } from '@mnaoumov/obsidian-lib/modals/prompt';
import { selectItem } from '@mnaoumov/obsidian-lib/modals/select-item';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';
import { PluginEventSourceImpl } from '@mnaoumov/obsidian-lib/plugin/plugin-event-source';
import {
  invokeAsyncSafely,
  setTimeoutAsync
} from '@mnaoumov/typescript-lib/async';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  MarkdownView,
  normalizePath
} from 'obsidian';

import type { PermanentLinksApi } from '../api.d.ts';
import type { LinkListEntry } from './keys/link-list.ts';

import {
  ALIASES_PROPERTY,
  areKeysMirrored,
  mirrorKeysIntoFrontmatter
} from './keys/aliases.ts';
import {
  formatKeyFilesResult,
  isInFolder,
  keyFiles
} from './keys/bulk-keys.ts';
import { KeyCommandHandler } from './keys/key-command-handler.ts';
import { resolveKeyEdit } from './keys/key-edit-modal.ts';
import { KeyFolderCommandHandler } from './keys/key-folder-command-handler.ts';
import { KeyForwarder } from './keys/key-forwarder.ts';
import { KeyLoader } from './keys/key-loader.ts';
import { KeyService } from './keys/key-service.ts';
import { generateKey } from './keys/key.ts';
import { formatLinkList } from './keys/link-list.ts';
import { LinkResolver } from './keys/link-resolver.ts';
import { NoteComposerComponent } from './keys/note-composer-component.ts';
import {
  buildPermanentLink,
  isValidRedirectorBaseUrl
} from './keys/permanent-link.ts';
import { getStartupNotePaths } from './keys/startup-note-paths.ts';
import { SubpathLinkCommandHandler } from './keys/subpath-link-command-handler.ts';
import {
  findSubpathTarget,
  generateBlockId
} from './keys/subpath-target.ts';
import { TombstoneCommandHandler } from './keys/tombstone-command-handler.ts';
import {
  listVaults,
  openVaultUri,
  pickVaultFolder
} from './keys/vault-navigation.ts';
import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettingsTab } from './plugin-settings-tab.ts';

const JSON_INDENT = 2;
const NEW_NOTE_SETTLE_IN_MILLISECONDS = 1000;
const INVALID_REDIRECTOR_REASON = 'the redirector base URL in the settings is not an http or https address without a #.';

interface LinkSubpath {
  readonly block?: string;
  readonly heading?: string;
}

export class Plugin extends PluginBase {
  private keyLoader?: KeyLoader;
  private keyService?: KeyService;
  private keysReady?: Promise<void>;
  private readonly newNoteSettleInMilliseconds = NEW_NOTE_SETTLE_IN_MILLISECONDS;
  private pluginSettingsTab?: PluginSettingsTab;

  protected override getPluginApis(): PluginApiDeclaration[] {
    const api: PermanentLinksApi = {
      addKey: (file, key) => this.getKeyService().addKey(file.path, key),
      assignKey: (file) => this.getKeyService().assignKey(file.path),
      getKeys: (file) => this.getKeyService().getKeys(file.path),
      moveKeys: (fromFile, toFile) => this.getKeyService().moveKeys(fromFile.path, toFile.path),
      resolve: (key) => {
        const entry = this.getKeyService().resolve(key);
        return entry ? this.app.vault.getFileByPath(entry.path) : null;
      }
    };
    return [{ api, apiVersion: '1.1.0' }];
  }

  protected override async onloadImpl(): Promise<void> {
    const settings = this.addChild(
      new PluginSettingsComponent({
        dataHandler: new PluginDataHandler(this),
        pluginEventSource: new PluginEventSourceImpl(this)
      })
    );
    this.pluginSettingsComponent = settings;
    const pluginSettingsTab = new PluginSettingsTab({ plugin: this, pluginSettingsComponent: settings });
    this.pluginSettingsTab = pluginSettingsTab;
    this.addChild(
      new PluginSettingsTabComponent({
        commandHandlerComponent: this.commandHandlerComponent,
        gitHubRepo: 'mnaoumov/obsidian-permanent-links',
        plugin: this,
        pluginSettingsTab
      })
    );
    this.addChild(
      new CallbackLayoutReadyComponent(this.app, async () => {
        this.keysReady = this.initializeKeys(settings);
        await this.keysReady;
      })
    );
    this.registerObsidianProtocolHandler('permanent-links', (params) => {
      invokeAsyncSafely(() => this.openPermanentLink(params, settings));
    });
    await this.commandHandlerComponent.registerCommandHandlers(() => [
      new OpenBugReportCommandHandler({
        app: this.app,
        gitHubRepo: 'mnaoumov/obsidian-permanent-links',
        pluginId: this.manifest.id
      }),
      new OpenDemoVaultCommandHandler({
        app: this.app,
        pluginId: this.manifest.id,
        pluginNoticeComponent: this.pluginNoticeComponent,
        pluginVersion: this.manifest.version
      })
    ]);
  }

  private async buildLink(file: TFile, settings: PluginSettingsComponent, subpath: LinkSubpath = {}): Promise<string> {
    const key = await this.getKeyService().assignKey(file.path);
    const redirectorBaseUrl = settings.settings.redirectorBaseUrl;
    return buildPermanentLink({
      ...subpath,
      key,
      redirectorBaseUrl: isValidRedirectorBaseUrl(redirectorBaseUrl) ? redirectorBaseUrl : '',
      vault: this.app.vault.getName()
    });
  }

  private async copyLink(file: TFile, settings: PluginSettingsComponent, subpath: LinkSubpath = {}): Promise<void> {
    const link = await this.buildLink(file, settings, subpath);
    await activeWindow.navigator.clipboard.writeText(link);
    this.pluginNoticeComponent.showNotice(
      isValidRedirectorBaseUrl(settings.settings.redirectorBaseUrl)
        ? 'Permanent link copied.'
        : `Permanent link copied as an obsidian:// link: ${INVALID_REDIRECTOR_REASON}`
    );
  }

  private async copyLinks(files: TFile[], settings: PluginSettingsComponent): Promise<void> {
    const entries: LinkListEntry[] = [];
    // One at a time, in selection order, so keys are assigned in the order the list shows them.
    for (const file of files) {
      entries.push({ link: await this.buildLink(file, settings), name: file.extension === 'md' ? file.basename : file.name });
    }
    await activeWindow.navigator.clipboard.writeText(formatLinkList(entries));
    this.pluginNoticeComponent.showNotice(
      isValidRedirectorBaseUrl(settings.settings.redirectorBaseUrl)
        ? `Permanent links of ${String(files.length)} files copied.`
        : `Permanent links of ${String(files.length)} files copied as obsidian:// links: ${INVALID_REDIRECTOR_REASON}`
    );
  }

  private async copySubpathLink(editor: Editor, context: MarkdownFileInfo, file: TFile, settings: PluginSettingsComponent): Promise<void> {
    if (context instanceof MarkdownView) {
      // The cache below is read from disk, so the cursor line must match the saved text.
      await context.save();
    }
    const target = findSubpathTarget({
      cache: await getCacheSafe(this.app, file),
      generateBlockId,
      line: editor.getCursor().line
    });
    if (!target) {
      this.pluginNoticeComponent.showNotice('Put the cursor on a heading or a block to copy a permanent link to it.');
      return;
    }
    if (target.kind === 'heading') {
      await this.copyLink(file, settings, { heading: target.heading });
      return;
    }
    const { insertion, insertOffset } = target;
    if (insertion !== null) {
      await this.app.vault.process(file, (content) => content.slice(0, insertOffset) + insertion + content.slice(insertOffset));
    }
    await this.copyLink(file, settings, { block: target.blockId });
  }

  private forwardPermanentLink(vault: string, query: Partial<ObsidianProtocolData>): Promise<void> {
    return new KeyForwarder({
      listVaultNames: (): string[] => listVaults(this.app).map((value) => value.name),
      notice: (message, link): void => {
        this.showForwardingNotice(message, link);
      },
      open: (url): void => {
        openVaultUri(this.app, url);
      }
    }).forward(vault, query);
  }

  private getKeyService(): KeyService {
    if (!this.keyService) {
      throw new Error('Permanent links are not ready. Wait for the vault to finish loading.');
    }
    return this.keyService;
  }

  private async initializeKeys(settings: PluginSettingsComponent): Promise<void> {
    const propertyName = settings.settings.keyPropertyName.trim();
    if (!propertyName) {
      throw new Error('Key property name must not be empty.');
    }
    const storePath = normalizePath(`${this.app.vault.configDir}/plugins/${this.manifest.id}/keys.json`);
    const service = new KeyService({
      fileExists: (path): boolean => this.app.vault.getFileByPath(path) !== null,
      generateKey: (): string => generateKey(settings.settings.keyFormat),
      getNotePaths: (): Promise<string[]> => getStartupNotePaths(this.app, propertyName),
      isNoteMirrored: (path, keys): boolean => !settings.settings.shouldMirrorKeysToAliases || areKeysMirrored(this.app.metadataCache.getFileCache(this.requireFile(path))?.frontmatter?.[ALIASES_PROPERTY], keys),
      notice: (message): void => {
        this.pluginNoticeComponent.showNotice(message);
      },
      readNoteKeys: (path): unknown => this.app.metadataCache.getFileCache(this.requireFile(path))?.frontmatter?.[propertyName] as unknown,
      readNoteReceipt: (path): unknown => this.app.metadataCache.getFileCache(this.requireFile(path))?.frontmatter?.[`${propertyName}-accepted`] as unknown,
      readStore: async (): Promise<unknown> => {
        const text = await retryOnFileSystemTimeout({
          // Never `exists`: it answers `false` for a locked or denied file too, and an empty store would then be saved over the keys.
          operationFunction: async (): Promise<null | string> => await this.app.vault.adapter.stat(storePath) ? await this.app.vault.adapter.read(storePath) : null,
          operationName: `Reading ${storePath}`
        });
        return text === null ? null : JSON.parse(text) as unknown;
      },
      resolveKeyEdit: (path, previous, next): Promise<'keep' | 'redirect' | 'revert'> => resolveKeyEdit(this.app, path, previous, next),
      writeNoteKeys: async (path, keys): Promise<void> => {
        await this.app.fileManager.processFrontMatter(this.requireFile(path), (frontmatter) => {
          if (!checkIsPlainObject(frontmatter)) {
            throw new Error('Frontmatter must be an object.');
          }
          if (settings.settings.shouldMirrorKeysToAliases) {
            mirrorKeysIntoFrontmatter(frontmatter, propertyName, keys);
          }
          if (keys.length > 0) {
            Object.defineProperty(frontmatter, propertyName, { configurable: true, enumerable: true, value: [...keys], writable: true });
          } else {
            Reflect.deleteProperty(frontmatter, propertyName);
          }
          Object.defineProperty(frontmatter, `${propertyName}-accepted`, { configurable: true, enumerable: true, value: [...keys], writable: true });
        });
      },
      writeStore: async (entries): Promise<void> => {
        const text = JSON.stringify(entries, null, JSON_INDENT);
        await retryOnFileSystemTimeout({
          operationFunction: () => this.app.vault.adapter.write(storePath, text),
          operationName: `Writing ${storePath}`
        });
      }
    });
    const loader = new KeyLoader({
      onFailed: (error): void => {
        this.showKeyLoadFailure(error, loader);
      },
      onLoaded: (): Promise<void> => this.onKeysLoaded(service, settings),
      reportError: (error): void => {
        console.error(error);
      },
      runLoad: (): Promise<void> => service.load()
    });
    this.keyLoader = loader;
    // Subscribe before the first read finishes, so startup indexing cannot fall between the snapshot and the listeners.
    // The loader holds the events until the keys load, and replays them then, so a failed load loses none of them.
    this.registerEvent(this.app.metadataCache.on('changed', (file) => {
      invokeAsyncSafely(() => loader.handle(() => service.reconcile([file.path])));
    }));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      invokeAsyncSafely(() => loader.handle(() => service.rename(oldPath, file.path)));
    }));
    this.registerEvent(this.app.vault.on('delete', (file) => {
      invokeAsyncSafely(() => loader.handle(() => service.deletePath(file.path)));
    }));
    this.registerEvent(this.app.vault.on('create', (file) => {
      invokeAsyncSafely(() =>
        loader.handle(async () => {
          await service.revivePath(file.path);
          if (settings.settings.shouldKeyFilesAutomatically) {
            await this.keyNewFile(file.path, service);
          }
        })
      );
    }));
    await loader.load();
  }

  private async keyEveryFile(service: KeyService): Promise<void> {
    const result = await this.keyPaths(this.app.vault.getFiles().map((file) => file.path), service);
    if (result.keyedCount > 0 || result.failedPaths.length > 0) {
      this.pluginNoticeComponent.showNotice(formatKeyFilesResult(result, 'the vault'));
    }
  }

  /**
  Keys every file once Obsidian has finished indexing, since keying a note writes its frontmatter. A long wait shows a notice.
  */
  private keyEveryFileOnceIndexed(service: KeyService): void {
    this.addChild(
      new CallbackMetadataCacheReadyComponent(this.app, (): Promise<void> => this.keyEveryFile(service), { pluginNoticeComponent: this.pluginNoticeComponent })
    );
  }

  private async keyFolder(folder: TFolder): Promise<void> {
    const service = this.getKeyService();
    const scope = folder.isRoot() ? 'the vault' : `folder ${folder.path}`;
    const paths = this.app.vault.getFiles().map((file) => file.path).filter((path) => isInFolder(path, folder.path) && service.getKeys(path).length === 0);
    if (paths.length === 0) {
      this.pluginNoticeComponent.showNotice(`Every file in ${scope} already has a permanent key.`);
      return;
    }
    const isConfirmed = await confirm({
      app: this.app,
      message: `Give a generated permanent key to ${String(paths.length)} ${paths.length === 1 ? 'file' : 'files'} without one in ${scope}? Every note among them gets a keys property.`,
      okButtonText: 'Key files',
      title: 'Key every file in folder'
    });
    if (!isConfirmed) {
      return;
    }
    this.pluginNoticeComponent.showNotice(formatKeyFilesResult(await this.keyPaths(paths, service), scope));
  }

  private async keyNewFile(path: string, service: KeyService): Promise<void> {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      return;
    }
    if (file.extension === 'md') {
      // Template plugins fill a new note right after it is created; a key written before that would be overwritten.
      await setTimeoutAsync(this.newNoteSettleInMilliseconds);
      // A copied note carries the original's keys: read them first, so the duplicate is resolved before a key is added.
      await getCacheSafe(this.app, file);
      await service.reconcile([path]);
    }
    await this.keyPaths([path], service);
  }

  private keyPaths(paths: readonly string[], service: KeyService): ReturnType<typeof keyFiles> {
    return keyFiles({
      assignKey: (path): Promise<string> => service.assignKey(path),
      fileExists: (path): boolean => this.app.vault.getFileByPath(path) !== null,
      hasKeys: (path): boolean => service.getKeys(path).length > 0,
      paths
    });
  }

  private async manageTombstones(): Promise<void> {
    const service = this.getKeyService();
    const entries = service.listTombstones();
    if (entries.length === 0) {
      this.pluginNoticeComponent.showNotice('There are no deleted permanent keys.');
      return;
    }
    const entry = await selectItem({
      app: this.app,
      items: entries,
      itemTextFunction: (value): string => `${value.key} — ${value.path} — ${value.deletedAt ?? ''}`,
      placeholder: 'Deleted keys: choose one to purge'
    });
    if (
      entry && await confirm({
        app: this.app,
        message: `Permanently forget “${entry.key}” at ${entry.path}? Old links will report an unknown key, and this key can be assigned again.`,
        okButtonText: 'Purge key',
        title: 'Purge deleted key'
      })
    ) {
      await service.purgeTombstones([entry.key]);
    }
  }

  private async onKeysLoaded(service: KeyService, settings: PluginSettingsComponent): Promise<void> {
    this.keyService = service;
    registerAsyncEvent(
      this,
      settings.on('saveSettings', (newState, oldState) => {
        if (newState.effectiveValues.shouldKeyFilesAutomatically && !oldState.effectiveValues.shouldKeyFilesAutomatically) {
          this.keyEveryFileOnceIndexed(service);
        }
      })
    );
    if (settings.settings.shouldKeyFilesAutomatically) {
      // Not awaited: links must open while a large vault is still being keyed. The service serializes the writes.
      this.keyEveryFileOnceIndexed(service);
    }
    this.addChild(new NoteComposerComponent(this.app, service));
    await this.commandHandlerComponent.registerCommandHandlers(() => [
      new KeyCommandHandler({
        execute: (file): Promise<void> => this.copyLink(file, settings),
        executeFiles: (files): Promise<void> => this.copyLinks(files, settings),
        icon: 'link',
        id: 'copy-permanent-link',
        name: 'Copy permanent link'
      }),
      new KeyCommandHandler({ execute: (file): Promise<void> => this.setKey(file), icon: 'key', id: 'set-key', name: 'Set key' }),
      new KeyCommandHandler({ execute: (file): Promise<void> => this.removeKey(file), icon: 'unlink', id: 'remove-key', name: 'Remove key' }),
      new KeyFolderCommandHandler((folder): Promise<void> => this.keyFolder(folder)),
      new SubpathLinkCommandHandler((editor, context, file): Promise<void> => this.copySubpathLink(editor, context, file, settings)),
      new TombstoneCommandHandler(() => this.manageTombstones())
    ]);
    // Obsidian keeps the rows it read as the tab was added, so the commands registered since then need a refresh.
    ensureNonNullable(this.pluginSettingsTab).refresh();
  }

  private async openPermanentLink(params: Partial<ObsidianProtocolData>, settings: PluginSettingsComponent): Promise<void> {
    if (!this.keysReady) {
      this.addChild(new CallbackLayoutReadyComponent(this.app, () => this.openPermanentLink(params, settings)));
      return;
    }
    await this.keysReady;
    // A link opened after a failed load retries it; a retry that fails again shows its notice once more.
    if (!await ensureNonNullable(this.keyLoader).load()) {
      return;
    }
    const service = this.getKeyService();
    const resolver = new LinkResolver({
      deleted: (message, path): void => {
        const fragment = createFragment();
        fragment.append(message, ' ');
        const button = createEl('button');
        button.textContent = 'Correct location';
        button.addEventListener('click', () => {
          invokeAsyncSafely(() => this.resolveMissingPath(path, params));
        });
        fragment.append(button);
        this.pluginNoticeComponent.showNotice(fragment);
      },
      fileExists: (path): boolean => this.app.vault.getFileByPath(path) !== null,
      forward: (vault, query): Promise<void> => this.forwardPermanentLink(vault, query),
      getFilePaths: (): string[] => this.app.vault.getFiles().map((file) => file.path),
      getVaultName: (): string => this.app.vault.getName(),
      lookup: (key): ReturnType<KeyService['lookup']> => service.lookup(key),
      missing: (path): Promise<void> => this.resolveMissingPath(path, params),
      notice: (message): void => {
        this.pluginNoticeComponent.showNotice(message);
      },
      open: async (path, query): Promise<void> => {
        await service.revivePath(path);
        const subpath = query['block'] ? `#^${query['block']}` : (query['heading'] ? `#${query['heading']}` : '');
        await this.app.workspace.openLinkText(path + subpath, '', query['openmode'] === 'tab');
      },
      shouldUseFileName: (): boolean => settings.settings.shouldResolveUniqueFileNames
    });
    await resolver.resolve(params);
  }

  private async removeKey(file: TFile): Promise<void> {
    const service = this.getKeyService();
    const keys = service.getKeys(file.path);
    if (keys.length === 0) {
      this.pluginNoticeComponent.showNotice('This file has no permanent keys.');
      return;
    }
    const key = keys.length === 1 ? ensureNonNullable(keys[0]) : await selectItem({
      app: this.app,
      items: keys,
      itemTextFunction: (value): string => value,
      placeholder: 'Choose a key to remove'
    });
    if (key === null) {
      return;
    }
    const isConfirmed = await confirm({
      app: this.app,
      message: `Remove “${key}” from ${file.path}? Every external link using this key will stop working.`,
      okButtonText: 'Remove key',
      title: 'Remove key'
    });
    if (isConfirmed) {
      await service.removeKey(file.path, key);
    }
  }

  private requireFile(path: string): TFile {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      throw new Error(`File no longer exists: ${path}`);
    }
    return file;
  }

  private async resolveMissingPath(path: string, query: Partial<ObsidianProtocolData> = {}): Promise<void> {
    const parts = path.split('/');
    parts.pop();
    let missingFolder = '';
    for (const part of parts) {
      const candidate = missingFolder ? `${missingFolder}/${part}` : part;
      if (!this.app.vault.getFolderByPath(candidate)) {
        missingFolder = candidate;
        break;
      }
      missingFolder = candidate;
    }
    const hasMissingFolder = missingFolder !== '' && !this.app.vault.getFolderByPath(missingFolder);
    const fileChoice = `I removed file ${path}`;
    const folderChoice = `I removed folder ${missingFolder}`;
    const movedFileChoice = `I moved file ${path} to another vault`;
    const movedFolderChoice = `I moved folder ${missingFolder} to another vault`;
    const choice = await selectItem({
      app: this.app,
      items: hasMissingFolder ? ['I don\'t know', folderChoice, fileChoice, movedFolderChoice, movedFileChoice] : ['I don\'t know', fileChoice, movedFileChoice],
      itemTextFunction: (value): string => value,
      placeholder: `File not found. Last known location: ${path}${hasMissingFolder ? `. Folder ${missingFolder} is also missing.` : ''}`
    });
    if (choice === movedFileChoice || choice === movedFolderChoice) {
      await this.resolveMovedPath(choice === movedFolderChoice ? missingFolder : path, query);
      return;
    }
    if (!(choice === fileChoice || choice === folderChoice)) {
      return;
    }

    await this.getKeyService().deletePath(choice === folderChoice ? missingFolder : path);
    this.pluginNoticeComponent.showNotice('The deleted location has been recorded.');
  }

  private async resolveMovedPath(path: string, query: Partial<ObsidianProtocolData>): Promise<void> {
    try {
      const otherFolder = { name: 'Choose another vault folder...', path: '' };
      const vault = await selectItem({
        app: this.app,
        items: [...listVaults(this.app).filter((value) => value.name.toLowerCase() !== this.app.vault.getName().toLowerCase()), otherFolder],
        itemTextFunction: (value): string => value.path ? `${value.name} - ${value.path}` : value.name,
        placeholder: 'Destination vault. For attachments, use Set key in that vault with the same key, or its unique-name fallback.'
      });
      if (!vault) {
        return;
      }
      const destination = vault.path ? vault : await pickVaultFolder(this.app);
      if (!destination) {
        return;
      }
      if (destination.name.toLowerCase() === this.app.vault.getName().toLowerCase()) {
        throw new Error('Choose a different destination vault.');
      }
      await this.getKeyService().forwardPath(path, destination.name);
      const target = query['key'] ? this.getKeyService().lookup(query['key'])?.forwardVault : undefined;
      if (target) {
        await this.forwardPermanentLink(target, query);
      }
    } catch (error) {
      this.pluginNoticeComponent.showNotice(`Could not select the destination vault. ${String(error)}`);
    }
  }

  private async setKey(file: TFile): Promise<void> {
    const service = this.getKeyService();
    const key = await prompt({
      app: this.app,
      placeholder: 'Letters, numbers, hyphens or underscores',
      title: 'Set key',
      valueValidator: (value): string => {
        try {
          service.validateKey(file.path, value);
          return '';
        } catch (error) {
          return String(error);
        }
      }
    });
    if (key !== null) {
      await service.addKey(file.path, key);
    }
  }

  private showForwardingNotice(message: string, link: string): void {
    const fragment = createFragment();
    fragment.append(message, ' ', link, ' ');
    const button = createEl('button');
    button.textContent = 'Copy new link';
    button.addEventListener('click', () => {
      invokeAsyncSafely(async () => {
        await activeWindow.navigator.clipboard.writeText(link);
        this.pluginNoticeComponent.showNotice('New permanent link copied.');
      });
    });
    fragment.append(button);
    this.pluginNoticeComponent.showNotice(fragment, { isPermanent: true });
  }

  private showKeyLoadFailure(error: unknown, loader: KeyLoader): void {
    console.error(error);
    const fragment = createFragment();
    fragment.append(
      `Could not load the permanent keys: ${String(error)}. Until they load, permanent links do not open, the key commands are unavailable, and file changes are held to be applied after the load.`,
      ' '
    );
    const button = createEl('button');
    button.textContent = 'Retry';
    button.addEventListener('click', () => {
      invokeAsyncSafely(() => loader.load());
    });
    fragment.append(button);
    this.pluginNoticeComponent.showNotice(fragment, { isPermanent: true });
  }
}
// Cspell:words openmode
