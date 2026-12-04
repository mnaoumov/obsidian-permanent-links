import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  expect,
  it
} from 'vitest';

it('lists each context-menu command in the settings tab with a switch that is stored', async () => {
  const result = await evalInObsidian({
    async callback({ app, lib: { clickElement, waitUntil } }) {
      function getRow(name: string): HTMLElement | null {
        return [...activeDocument.querySelectorAll<HTMLElement>(':scope .modal .setting-item')]
          .find((element) => element.querySelector('.setting-item-name')?.textContent.endsWith(name)) ?? null;
      }
      function getSwitch(): HTMLElement | null {
        return getRow('Set key')?.querySelector<HTMLElement>('.checkbox-container') ?? null;
      }
      async function setSwitch(isOn: boolean): Promise<void> {
        const toggle = getSwitch();
        if (!toggle) {
          throw new Error('No switch');
        }
        toggle.scrollIntoView();
        await clickElement({ element: toggle });
        await waitUntil({ message: 'the switch to change', predicate: () => getSwitch()?.hasClass('is-enabled') === isOn });
      }

      app.setting.open();
      app.setting.openTabById('permanent-links');
      await waitUntil({ message: 'the switch of the command', predicate: () => getSwitch() !== null });
      const listed = [
        'Commands and menus',
        'Copy permanent link',
        'Copy permanent link to heading or block',
        'Key every file in folder',
        'Remove key',
        'Set key'
      ].map((name) => getRow(name) !== null);
      const wasOn = getSwitch()?.hasClass('is-enabled');
      const hasPaletteOnlyRow = getRow('List and purge deleted keys') !== null;
      await setSwitch(false);
      const dataPath = `${app.vault.configDir}/plugins/permanent-links/data.json`;
      await waitUntil({
        message: 'the switch to be stored',
        async predicate() {
          if (!await app.vault.adapter.exists(dataPath)) {
            return false;
          }
          const data = await app.vault.adapter.read(dataPath);
          return data.includes('"set-key"');
        }
      });
      await setSwitch(true);
      app.setting.close();
      return { hasPaletteOnlyRow, listed, wasOn };
    },
    vaultPath: getTemporaryVault().path
  });
  expect(result).toStrictEqual({ hasPaletteOnlyRow: false, listed: [true, true, true, true, true, true], wasOn: true });
});

it('offers the key commands in the File explorer menu of one file', async () => {
  const titles = await evalInObsidian({
    async callback({ app, lib: { clickElement, pressKey, waitUntil } }) {
      function getFileRow(): HTMLElement | null {
        return activeDocument.querySelector<HTMLElement>(':scope .nav-file-title[data-path="Menu.md"]');
      }
      function hasMenu(): boolean {
        return activeDocument.querySelector(':scope .menu .menu-item') !== null;
      }

      await app.vault.create('Menu.md', 'Body');
      app.workspace.leftSplit.expand();
      const [explorerLeaf] = app.workspace.getLeavesOfType('file-explorer');
      if (!explorerLeaf) {
        throw new Error('No file explorer');
      }
      await app.workspace.revealLeaf(explorerLeaf);
      await waitUntil({ message: 'the row of the file', predicate: () => getFileRow() !== null });
      const row = getFileRow();
      if (!row) {
        throw new Error('No row');
      }
      await clickElement({ button: 'right', element: row });
      await waitUntil({ message: 'the file menu to open', predicate: hasMenu });
      const pluginEntry = [...activeDocument.querySelectorAll<HTMLElement>(':scope .menu .menu-item')]
        .find((element) => element.textContent === 'Permanent Links');
      if (!pluginEntry) {
        throw new Error('No plugin submenu');
      }
      await clickElement({ element: pluginEntry });
      function getTitles(): string[] {
        return [...activeDocument.querySelectorAll(':scope .menu .menu-item')].map((element) => element.textContent);
      }
      await waitUntil({ message: 'the submenu to open', predicate: () => getTitles().includes('Set key') });
      const menuTitles = getTitles();
      await pressKey({ key: 'Escape' });
      await pressKey({ key: 'Escape' });
      return menuTitles;
    },
    vaultPath: getTemporaryVault().path
  });
  expect(titles).toEqual(expect.arrayContaining(['Copy permanent link', 'Remove key', 'Set key']));
});
