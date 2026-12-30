# CHANGELOG

## 1.3.0

This release has 2 new features, 7 fixes and 2 documentation changes. 8 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **commands:** add `Request a feature` and `Start a discussion`
- **notices:** show a notice while waiting for Obsidian indexing

### Fixed

- **notices:** let the notice of a forwarded link hide by itself
- **notices:** keep notice buttons apart from the text
- **settings:** never save the defaults over settings that could not be read
- **keys:** never take a locked key store for a missing one
- **keys:** retry the key store read and write on file-system timeouts
- **manifest:** give manifest.json the README's one-line description
- **keys:** survive a failed key store load without unhandled errors or a reload

### Documentation

- add .env.example with every key of .env
- **changelog:** link issue references

## 1.2.0

This release has 2 new features and 10 documentation changes. 11 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- **settings:** link the update notice straight to the repository changelog
- **settings:** add switches for the context-menu commands and restore the single-file menu entries

### Documentation

- say properties in user-facing text, with one gloss per page
- name the current integration harness version in AGENTS.md
- keep the Permanent links tour entry to three sentences
- rewrite the README to the four-audience skeleton
- build the documentation site from the demo vault
- update the local build path example
- **readme:** add the missing comma to the Debugging section
- write the remaining command names as code
- write command names as one code span
- say the Open demo vault command is desktop-only

## 1.1.0

This release has 4 new features, 1 fix and 6 documentation changes. 9 maintenance commits (tests, build, CI, refactoring, dependencies) are not listed.

### New

- (Toggleable) Automatic Permanent-Linking ([#1](https://github.com/mnaoumov/obsidian-permanent-links/issues/1))
- copy permanent links of several files selected in the File explorer
- copy a permanent link to the heading or block at the cursor
- add an opt-in redirector base URL for copied permanent links

### Fixed

- load again after an update or Hot Reload instead of failing on an already published API

### Documentation

- refresh the See also section
- restore the README badge line
- use the plugin badge line in the README
- point the install section at the community directory listing
- record the current integration harness version
- link the changelog now that 1.0.0 is released

## 1.0.0

First release of `Permanent Links`: give a note or an attachment a permanent key when you ask for one, and open it through a link that keeps working wherever the file moves.

- **Copy permanent link** gives the active file a generated key if it has none (12 letters and digits, or a GUID without hyphens) and copies an `obsidian://permanent-links` link to it. The link can point at a heading or a block.
- **Set key** adds a readable key in any script as an alias, so older links keep working. **Remove key** asks before it removes one.
- Attachments get keys too. They are kept in the plugin's readable `keys.json`, because an attachment has no frontmatter.
- Moves, renames and deletions are followed. A moved file's link opens it at its new path, and a deleted file's link says when the file was deleted and where it last was. A restored file gets its keys back. **List and purge deleted keys** manages these records.
- Conflicts are repaired safely. A copied note loses the duplicate key, and a key edited by hand opens a dialog whose default keeps old links working. A core `Note Composer` merge offers to move the merged note's keys to the target.
- Moving to another vault: tell the old vault where a file went, and its old links forward there.
- Optional settings: mirror note keys into `aliases` for the Quick Switcher and link suggestions, and open an unknown key by a unique file name.
- An API for other plugins (`api.d.ts`, contract version 1.1.0) reads, resolves, assigns and moves keys.
- Startup uses the `Advanced Metadata Cache` property index when it is available.
- A demo vault ships with the release, with an **Open demo vault** command and a **Report a bug** command.
