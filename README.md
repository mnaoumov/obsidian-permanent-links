# Permanent Links

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/mnaoumov/obsidian-permanent-links)](https://github.com/mnaoumov/obsidian-permanent-links/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27permanent-links%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/permanent-links) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/mnaoumov/obsidian-permanent-links?label=Obsidian)](https://github.com/mnaoumov/obsidian-permanent-links/blob/main/manifest.json) [![CI](https://img.shields.io/github/actions/workflow/status/mnaoumov/obsidian-permanent-links/ci.yml?branch=main&label=CI)](https://github.com/mnaoumov/obsidian-permanent-links/actions/workflows/ci.yml) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/mnaoumov/obsidian-permanent-links)

Gives a note or an attachment a permanent key, and copies a link that opens it wherever it has moved since.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/images/films/moved-note.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/mnaoumov/obsidian-permanent-links/HEAD/images/films/moved-note.png"><img src="images/films/moved-note.gif" alt="Copy permanent link copies a link to the note Travel log; the note then moves into a folder of its own, and the same link still opens it" width="600"></picture></a>

<!-- markdownlint-enable MD033 -->

- Links that survive moves and renames: `obsidian://permanent-links?vault=<vault>&key=<key>` names a key, not a path, so bookmarks, messages and other vaults keep working.
- Keys only where you ask, for notes and attachments alike; a note keeps them in its properties (the YAML frontmatter at the top of the note), which any tool can read.
- Links to deleted files say so plainly, with when the file was deleted and where it last was.
- Duplicated notes, keys edited by hand and core `Note Composer` merges are repaired without breaking old links.
- Links to a heading or a block, and old links forwarded to the vault a file moved to.

## Quick start

1. Install the plugin from [the official Community Plugins repository](https://community.obsidian.md/plugins/permanent-links) and enable it.
2. Open a note and run `Permanent Links: Copy permanent link` from the Command Palette.
3. Paste the link anywhere outside the vault, move or rename the note, and click the link: it opens the note at its new place.

The documentation is an interactive demo vault, with buttons that copy, open, move and delete supplied files so you can watch the links keep working. You can open it by:

1. [Browsing it online](https://mnaoumov.dev/obsidian-permanent-links/), with nothing installed.
2. Running the `Permanent Links: Open demo vault` command, on desktop.
3. Downloading `permanent-links-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-permanent-links/releases).

## Feature tour

### Permanent links

Obsidian updates every link inside the vault when a note moves, but not the `obsidian://open?file=...` links in bookmarks, emails, task trackers and other vaults. `Copy permanent link` gives the file a generated key if it has none and copies a link that carries the key; on several files selected in the File explorer it copies one Markdown list of links. `Copy permanent link to heading or block` copies a link that opens at the heading or block under the cursor, and `Set key` adds a readable key in any script, such as `plan-2026`.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="A note carries its keys in a property" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Permanent links](https://mnaoumov.dev/obsidian-permanent-links/guides/permanent-links/)

### Moved and deleted files

Moves, renames and folder renames are followed, so the link opens the file at its new path. A deleted file's link says when it was deleted and where it last was, and a restored file gets its keys back.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/images/screenshots/screenshot-desktop-4.png"><img src="images/screenshots/screenshot-desktop-4.png" alt="A link to a deleted file says when and where" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Moved and deleted files](https://mnaoumov.dev/obsidian-permanent-links/guides/moved-and-deleted-files/)

### Key conflicts and manual edits

A copied note loses the duplicate key, so a key always opens one file. A key edited by hand opens a dialog whose default keeps old links working, and a core `Note Composer` merge offers to move the merged note's keys to the target.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="Editing a key by hand offers to keep old links" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Key conflicts](https://mnaoumov.dev/obsidian-permanent-links/guides/key-conflicts/)

### Moving between vaults

Tell the old vault where a file or a folder went, and its old links forward to the new vault.

More: [Moving between vaults](https://mnaoumov.dev/obsidian-permanent-links/guides/moving-between-vaults/)

### Settings

A file gets a key only when you ask, by default. **Key every file automatically** keys every file, and `Key every file in folder` keys one folder. **Mirror keys into aliases** lets the Quick Switcher find a note by its key, and **Redirector base URL** copies `https` links through a redirector you host, for chat apps and email clients that strip `obsidian://` links.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/images/screenshots/screenshot-desktop-5.png"><img src="images/screenshots/screenshot-desktop-5.png" alt="Choose the key property and a file name fallback" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Settings](https://mnaoumov.dev/obsidian-permanent-links/guides/settings/)

## Documentation

- [Documentation](https://mnaoumov.dev/obsidian-permanent-links/): the demo vault as a website, one guide per feature.
- [Settings](https://mnaoumov.dev/obsidian-permanent-links/guides/settings/): every setting by its `data.json` key, and a ready [redirector](https://mnaoumov.dev/obsidian-permanent-links/guides/settings/#redirector).
- [For plugin developers](https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/docs/api.md): how to get the API, declared in `api.d.ts`, and what it lets a plugin do.
- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): debug messages for this plugin (id: `permanent-links`) are hidden by default.
- [Changelog](https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/CHANGELOG.md)
- [Contributing](https://github.com/mnaoumov/obsidian-permanent-links/blob/HEAD/CONTRIBUTING.md)
- [Beta versions](https://github.com/mnaoumov/obsidian-permanent-links/releases): install the latest beta with [BRAT](https://community.obsidian.md/plugins/obsidian42-brat), by clicking [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/mnaoumov/obsidian-permanent-links).

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Permanent Links` differs |
| --- | --- | --- |
| [`Abbrlink`](https://community.obsidian.md/plugins/abbrlink) | writes a short hash into an `abbrlink` property for static-site permalinks; for every file in a batch or for each new file; configurable hash length | Covers part of it: writes ids, but opens nothing by them; keys a file only when asked; keys attachments too |
| [`Add an ID to the front matter`](https://community.obsidian.md/plugins/guid-front-matter) | adds a globally unique id to the properties of every note | Covers part of it: writes ids, but opens nothing by them; keys a file only when asked; keys attachments too |
| [`Advanced URI`](https://community.obsidian.md/plugins/obsidian-advanced-uri) | `obsidian://adv-uri` links for many actions; opens a note by an id property; can generate the id | Same goal for links to notes: adds attachments; an index instead of a scan; duplicate repair; a record of deleted files; a warning when a key is edited by hand; forwarding to another vault |
| [`Copy Link`](https://community.obsidian.md/plugins/copy-link) | commands to copy wikilinks, embeds and footnotes to a file, heading or block; copies an `obsidian://open` URL to a block | Covers part of it: its block URL names the file by its path, so it breaks when the file moves; this plugin's link names a key |
| [`Microsoft-Compatible Link`](https://community.obsidian.md/plugins/obsid-link) | copies or opens an `https://obsid.net` link that redirects to `obsidian://open`, so it stays clickable where custom URI schemes are stripped | Different approach: its link names the file by its path, so it breaks when the file moves; this plugin's link names a key; no `https` wrapper |
| [`Note UID Generator`](https://community.obsidian.md/plugins/note_uid_generator) | generates UUID, NanoID, ULID or Snowflake ids into properties, automatically or by command; duplicate detection; copies a note's id, or titles and ids of several notes | Covers part of it: writes and copies ids, but opens nothing by them; keys attachments too |
| [`Notes UID`](https://github.com/mrjackphil/obsidian-note-uid) | `obsidian://open-by-uid` opens a note by an `id` property; unlisted, last changed in 2021 | Same goal for links to notes: adds key generation; attachments; an index instead of a scan; deleted-file records; duplicate repair |
| [`Vault Permalink Kit`](https://github.com/Convex-Works/vault-permalink-kit) | copies an `obsidian://open-document` link with a UUID stored in a `permalink` property; opens it by scanning the vault; optional `https` redirector base URL; unlisted | Same goal for links to notes: adds attachments; an index instead of a scan; several keys per file; deleted-file records; duplicate repair; no `https` redirector |

Last searched for similar plugins on 2026-11-21.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-permanent-links/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the `Permanent Links: Report a bug` command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in. `Permanent Links: Request a feature` opens the feature request form with the plugin version filled in, and `Permanent Links: Start a discussion` opens a new question in the repository's Discussions.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-permanent-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [Michael Naumov](https://github.com/mnaoumov/)
