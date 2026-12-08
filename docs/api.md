# The `Permanent Links` API

This is the reference for plugin developers: how to get the API handle, and what it lets a plugin do.

## Getting the API

This plugin publishes an API, declared in [api.d.ts](../api.d.ts), for plugins that want to read a file's keys, resolve a key to a file, assign or add a key, or move keys from one file to another when they merge notes.

```ts
import { watchPluginApi } from '@mnaoumov/obsidian-lib/plugin/plugin-api';

import type { PermanentLinksApi } from './api.d.ts';

const apiRef = watchPluginApi<PermanentLinksApi>({
  apiVersionRange: '^1.1.0',
  app: this.app,
  component: this,
  pluginId: 'permanent-links'
});

// `value` is always current: `null` while this plugin is not loaded, and non-`null` on its own once it is.
const api = apiRef.value;
if (api) {
  console.log(api.getKeys(file)); // ['project-plan', 'plan-2026']
}
```

The handle comes from the `@mnaoumov/obsidian-lib` plugin registry; [Cross-plugin APIs](https://mnaoumov.dev/obsidian-lib/guides/cross-plugin-apis/) covers `watchPluginApi` and the registry from the library's side. The contract version is `1.1.0`, and it moves independently of the plugin's own version, so ask for a range.

If you would rather not depend on `@mnaoumov/obsidian-lib` for the handle, the registry is a documented wire protocol you can read directly: see [Plugin API protocol](https://mnaoumov.dev/obsidian-lib/guides/plugin-api-protocol/).

## What it answers

Every member is documented in [api.d.ts](../api.d.ts). In short:

- Reading a file's keys, and resolving a key to a live file. A key that belongs to no live file resolves to `null`, and so does a deleted file.
- Assigning a generated key, and adding a key of your own.
- `moveKeys(fromFile, toFile)`, for a plugin that merges notes: every key of the source moves to the destination, which keeps its own primary key, so links to the merged-away note keep working. Await it before you delete the source; it moves identities, not content.
- A call made before the plugin has finished reading the vault at startup reports that the vault is not ready.
