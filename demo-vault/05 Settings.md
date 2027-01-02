# Settings

Every setting `Permanent Links` stores, listed by the **key it is written under in `data.json`** rather than by its display label — that is what you see when you open the file, hit a sync conflict, or read a support thread.

Find them in Obsidian under **Settings → Community plugins → `Permanent Links`**.

## General

- `keyFormat`
  - the shape of a key that `Copy permanent link` generates, shown as **Generated key format**. `short` (the default) is 12 random characters from `a-z0-9`; `guid` is a random GUID written without hyphens, 32 lowercase hexadecimal characters such as `3f2a9c0e8b1d4e6fa7c5b2d9e0f1a3b4`. It changes only keys generated from now on: existing keys keep working, and a key you type with `Set key` may take either shape whatever this says.
- `keyPropertyName`
  - the list property a note keeps its keys in, among its properties (the YAML frontmatter at the top of the note), shown as **Key property name**. Defaults to `keys`. The acceptance receipt beside it is named after it, `<keyPropertyName>-accepted`. Changing it needs a plugin reload, and does not move keys already stored under the old name.
- `redirectorBaseUrl`
  - shown as **Redirector base URL**, empty by default. When it holds an `http` or `https` address of a redirector you host, `Copy permanent link` copies `<base>?vault=<vault>&key=<key>` instead of the `obsidian://` link, so chat apps and email clients that strip custom links keep it clickable. The redirector must redirect to `obsidian://permanent-links` with every query parameter it received; the Redirector section below has a ready one. An address that is not `http` or `https`, or that has a `#`, is ignored with a notice, and the `obsidian://` link is copied.
- `shouldKeyFilesAutomatically`
  - shown as **Key every file automatically**, off by default. When it is on, every file without a key gets a generated one: all of them at once when you turn it on and each time the vault loads, and every new file as it is created. Every note gets a `keys` property. A new note is keyed a second after it is created, so a template plugin can fill it first, and a copied note first loses the duplicate key, as [03 Key conflicts](<./03 Key conflicts.md>) describes, then gets a key of its own. A file whose key you removed with `Remove key` gets a new one the next time the vault loads. Turning it off removes no keys. To key one folder only, use `Key every file in folder` instead: see [01 Permanent links](<./01 Permanent links.md>).
- `shouldMirrorKeysToAliases`
  - shown as **Mirror keys into aliases**, off by default. When it is on, every key of a note is also listed in its `aliases` property, so the Quick Switcher and the link suggestions find the note when you type a key such as `plan-2026`. Choosing the suggestion inserts a link to the note itself; Obsidian does not resolve a bare `[[plan-2026]]` through an alias. Aliases you wrote yourself are never touched: a key the plugin removes (`Remove key`, a duplicate, a move to another note) takes only its own alias with it, and editing `aliases` by hand never changes a key. A keyed note whose alias list lacks one of its keys gets it back the next time the plugin reads the note, so existing notes are filled in on the next plugin load. Turning it off leaves the aliases already added in place.
- `shouldResolveUniqueFileNames`
  - shown as **Resolve unique file names**, off by default. When it is on, a link whose key the vault does not know opens the one file whose name, without its extension, matches the key, compared without regard to case. When several files share that name, the link lists them and opens none. A real key always wins over a file name.

## Commands and menus

The last section of the settings tab governs the entries the plugin adds to the editor, file and folder context menus. It is stored under `__obsidianLib.commandSwitches`:

- `hiddenCommandIds`
  - the commands taken out of the context menus. Empty by default. Turn a command's switch off to take its entry out, or click **Hide all** to take out every entry; **Reset** puts them back. A hidden command still runs from the Command Palette and its hotkeys.
- `shouldAddCommandsToSubmenu`
  - on or off. On by default: the entries are grouped in a submenu named after the plugin. Off: each entry is in the menu itself.

## Redirector

**Redirector base URL** is empty by default, and the plugin never sends links through anyone else's domain: a permanent link that depends on a service you do not control is only as permanent as that service. To use it, host a redirector that answers every request with a redirect to `obsidian://permanent-links`, carrying the **whole query string** it received, so `vault`, `key`, `heading`, `block` and `openmode` all survive. For example, a `Cloudflare Workers` script:

```js
export default {
  fetch(request) {
    const { search } = new URL(request.url);
    return new Response(null, { headers: { Location: `obsidian://permanent-links${search}` }, status: 302 });
  }
};
```

Then set **Redirector base URL** to its address, such as `https://links.example.com/open`. The base must be an `http` or `https` address without a `#`; when it is not, `Copy permanent link` copies the `obsidian://` link and says why. A base that already has a query gets the link's parameters appended with `&`. Keep the redirector at the same address for as long as the links you shared should work.

The idea and the shape of the setting come from `Vault Permalink Kit` (MIT, Copyright (c) 2024 Convex Works).

## Try it

The link `obsidian://permanent-links?vault=<vault>&key=floor-plan` names a key nobody assigned. Open it with the setting off and the notice reports an unknown key:

```codescript-toolkit-button
---
caption: Open the link key=floor-plan
---
await require('/demoSetup.ts').openFloorPlanByName(app);
```

Turn the setting on, and the same link opens the attachment `floor-plan.svg`, the one file with that name. The change applies live, with no reload.

```codescript-toolkit-button
---
caption: Turn shouldResolveUniqueFileNames on
---
await require('/demoSetup.ts').setShouldResolveUniqueFileNames(app, true);
```

```codescript-toolkit-button
---
caption: Open the link key=floor-plan again
---
await require('/demoSetup.ts').openFloorPlanByName(app);
```

Manual equivalent: turn on **Resolve unique file names** in the settings tab and open the same link from a browser's address bar.

When you are done, put it back:

```codescript-toolkit-button
---
caption: Turn shouldResolveUniqueFileNames off
---
await require('/demoSetup.ts').setShouldResolveUniqueFileNames(app, false);
```

Manual equivalent: turn the toggle off again.

This fallback helps an attachment that moved to another vault without its key: see [04 Moving between vaults](<./04 Moving between vaults.md>).
