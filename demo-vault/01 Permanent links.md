# Permanent links

A permanent link looks like `obsidian://permanent-links?vault=<vault>&key=<key>`. It names the file by a key, not by a path, so it keeps working after the file moves. A file gets a key only when you ask for one: `Permanent Links` keys every file in a folder or in the vault only when you tell it to, as [Key every file in a folder](#key-every-file-in-a-folder) describes.

A note keeps its keys in the `keys` list among its properties (the YAML frontmatter at the top of the note), so the key travels with the note and a text search finds it. An attachment cannot carry properties, so its keys live in the plugin's `keys.json`. Every command below works on the active file, and on any file from its context menu in the File explorer.

## Copy permanent link

`Permanent Links: Copy permanent link` copies the link of the active file. A file with no key first gets a generated one: 12 random characters from `a-z0-9`, or a GUID without hyphens if you choose that shape in [Settings](<./05 Settings.md>). A file that already has keys reuses its first one, its primary key.

```codescript-toolkit-button
---
caption: Create New note and copy its permanent link
---
await require('/demoSetup.ts').copyNewNoteLink(app);
```

Open `Materials/01 Permanent links/New note.md` now and its properties show the generated key in `keys`, with the same value in `keys-accepted` ([03 Key conflicts](<./03 Key conflicts.md>) explains that second list).

Manual equivalent: create any note and run `Permanent Links: Copy permanent link` from the Command Palette, or right-click the note in the File explorer and choose it from the menu.

`New note` is gitignored, so it stays out of your repository.

### Copy links of several files

Select several files in the File explorer (`Ctrl`-click or `Shift`-click, `Cmd`-click on macOS), right-click the selection and choose **Copy permanent link**. Every selected note or attachment without a key gets one, and the clipboard receives one Markdown list, one `- [name](link)` line per file in the order you selected them, ready to paste into a note:

```markdown
- [Project plan](obsidian://permanent-links?vault=...&key=project-plan)
- [floor-plan.svg](obsidian://permanent-links?vault=...&key=...)
```

Manual equivalent: select `Project plan` and `floor-plan.svg` in `Materials/01 Permanent links/`, right-click and choose **Copy permanent link**. A selection that includes a folder does not offer the item.

## Key every file in a folder

Right-click a folder in the File explorer and choose **Key every file in folder**. It counts the files in that folder and the folders inside it that have no key, asks before it writes anything, and then gives each one a generated key: notes in their `keys` property, attachments in `keys.json`. Files that already have keys keep them. A notice says how many files were keyed, and names any file it could not key.

Manual equivalent: right-click `Materials/01 Permanent links` and choose **Key every file in folder**, or run `Permanent Links: Key every file in folder` from the Command Palette, which works on the folder of the active file. To key every file in the vault, now and from then on, turn on **Key every file automatically** in [Settings](<./05 Settings.md>).

## Open a link to a heading or a block

A permanent link opens the file wherever it is. Add `&heading=<heading>` or `&block=<block id>` to land on a part of a note, as an ordinary Obsidian link does.

```codescript-toolkit-button
---
caption: Open Project plan at its Budget heading
---
await require('/demoSetup.ts').openProjectPlanHeading(app);
```

```codescript-toolkit-button
---
caption: Open Project plan at its deadline block
---
await require('/demoSetup.ts').openProjectPlanBlock(app);
```

Manual equivalent: copy the link of [Project plan](<./Materials/01 Permanent links/Project plan.md>), append `&heading=Budget` or `&block=deadline`, and paste it into a browser's address bar. Add `&openmode=tab` to open the file in a new tab.

A link to a key the vault does not know says so in a notice, rather than opening the wrong file.

## Copy a link to a heading or a block

`Permanent Links: Copy permanent link to heading or block` copies a link that opens at the heading or block under the cursor. On a heading line it adds `&heading=<heading>`. In a paragraph, list item, table, quote or code block it adds `&block=<block id>`, reusing the block's id or giving it a new one: six random characters from `a-z0-9`, at the end of a paragraph or list item, and on a line of its own after any other block. A note with no key gets one first, as `Copy permanent link` does. Only the block at the cursor counts, even with a longer selection.

```codescript-toolkit-button
---
caption: Copy a link to the paragraph of New note
---
await require('/demoSetup.ts').copyNewNoteBlockLink(app);
```

`New note` now ends its paragraph with `^` and the new block id, and the copied link opens the note there.

Manual equivalent: put the cursor in a heading or a paragraph and run the command from the Command Palette, or right-click and choose it from the editor menu.

## Set key

`Permanent Links: Set key` asks for a readable key and adds it to the file as an alias. The keys the file already has keep working, so links already sent out do not break.

```codescript-toolkit-button
---
caption: Set a readable key on Project plan
---
await require('/demoSetup.ts').setProjectPlanKey(app);
```

Type `plan-2026` and press Enter, then look at the note's `keys` list: `project-plan` stays first, and `plan-2026` is added after it.

Manual equivalent: open the note and run `Permanent Links: Set key`.

A typed key may use letters and digits of any script, `-` and `_`, from 1 to 64 characters. It is unique in the vault, compared without regard to case, so `Plan` and `plan` cannot belong to two files. The prompt explains why a key is refused.

## Remove key

`Permanent Links: Remove key` removes one key from the file, after asking, because every link that uses it stops working. A file with several keys asks which one first.

```codescript-toolkit-button
---
caption: Remove the key of New note
---
await require('/demoSetup.ts').removeNewNoteKey(app);
```

Manual equivalent: open a keyed note and run `Permanent Links: Remove key`.

## Attachments

An attachment gets a key just like a note, but the key lives only in `keys.json`, because an attachment has no properties to hold it. Its key is generated independently of its file name.

```codescript-toolkit-button
---
caption: Copy and open the permanent link of floor-plan.svg
---
await require('/demoSetup.ts').copyAndOpenAttachmentLink(app);
```

Manual equivalent: right-click `Materials/01 Permanent links/floor-plan.svg` in the File explorer, choose **Copy permanent link**, and paste the link into a browser's address bar. `Set key` and `Remove key` work on attachments too.
