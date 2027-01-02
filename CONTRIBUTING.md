# Contributing

Contributions are welcome! Here's how to get started.

## Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-permanent-links/issues/new/choose), not as blank issues.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-permanent-links/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## Prerequisites

- [Node.js](https://nodejs.org/) (latest LTS recommended)
- `npm` (comes with Node.js)

## Setup

```bash
git clone https://github.com/mnaoumov/obsidian-permanent-links.git
cd obsidian-permanent-links
npm install
```

Then copy `.env.example` to `.env` and fill in what you need. The comment above each key says what needs it, and `git` ignores `.env`.

## Development Workflow

### Dev Mode

```bash
npm run dev
```

Copy `dist/main.js`, `dist/manifest.json`, and `dist/styles.css` to your vault's `.obsidian/plugins/permanent-links/` directory, or set the `OBSIDIAN_CONFIG_FOLDER` variable in `.env` to auto-copy on build.

### Build

```bash
npm run build
```

### Available Scripts

- `npm run dev` — Build in watch mode for development
- `npm run build` — Production build
- `npm run release` — Bump version and update `manifest.json` / `versions.json`
- `npm run gate` — Run every check the release runs (format, spelling, Markdown, build, lint, tests), before committing
- `npm run lint` — Run linter
- `npm run format` — Format code
- `npm run spellcheck` — Check spelling
- `npm run lint:md` — Lint Markdown files
- `npm test` — Run tests (unit tests run against [`obsidian-test-mocks`](https://www.npmjs.com/package/obsidian-test-mocks); `.svelte` / `.vue` components are stubbed, so render them in an integration test instead)
- `npm run commit` — Commit with a guided Conventional Commits prompt

Desktop integration files share one temporary vault. Scope store assertions to the fixture's key: other tests intentionally leave deleted-key records, so restoring one file must not require every tombstone in `keys.json` to disappear.

They share one Obsidian as well, so `scripts/vitest-setup-close-dialogs.ts` fails a desktop or Android integration test that leaves a dialog open, naming the dialog, and closes it before the next test. Give each `pollInObsidian` a `timeoutInMilliseconds` below the test timeout and a `timeoutMessage`: its default is longer than the test timeout, so a poll that hangs is reported only as `Test timed out` and keeps polling into the next tests.

## Demo vault

`demo-vault/` is this plugin's documentation: a real Obsidian vault whose notes explain each feature and demonstrate it with `codescript-toolkit-button`s that run TypeScript through [CodeScript Toolkit](https://github.com/mnaoumov/obsidian-codescript-toolkit). `npm run release` archives it into the `GitHub` release, injecting the freshly built plugin and the `demo-vault-helper` bootstrap plugin into the archived copy — so nothing plugin-related is committed under `demo-vault/.obsidian/plugins/`.

When you add a user-facing feature, add or update its note in the same change.

### One-time setup before the button suite can run

`npm run test:integration:demo-vault` opens a copy of `demo-vault/` in a real Obsidian and clicks every button in it. It needs the `CodeScript Toolkit` binary, which it copies out of your own `demo-vault/` to keep the run hermetic. Open `demo-vault/` in Obsidian once and let `demo-vault-helper` install `CodeScript Toolkit`; the installed copy is gitignored, so each machine does this for itself. Until then the suite fails with a message telling you exactly this.

### Checking the vault

- `npm run test:integration:no-app` — the coverage suite. Reads the notes without launching Obsidian and enforces the authoring rules: an `# H1` and a prose opener per note, Markdown links rather than wikilinks, no `[Docs]` line, every note reachable from `00 Start.md`.
- `npm run test:integration:demo-vault` — the button suite. A button fails at click time, so this is the only gate that can catch a broken one.

## Configuration

### Startup reconciliation benchmark

Build `Advanced Metadata Cache` separately, then point the benchmark at its `dist/build` directory. The benchmark copies that build into an isolated test vault; it does not change that checkout. It creates 37,000 notes, with permanent keys on 100, and alternates six indexed and six fallback reloads. It checks identical stores and records elapsed time, vault walks and metadata reads.

```powershell
$env:PERMANENT_LINKS_AMC_BUILD_PATH = 'F:/dev/@obsidian/obsidian-advanced-metadata-cache/dist/build'
npm run build
npm run test:integration:desktop:performance
```

The timings measure this plugin's warm reconciliation, including plugin reload and readiness polling. AMC registration and its safe index wait are completed before each indexed measurement; the initial registration/wait is reported separately. These timings do not claim a reduction in Obsidian's total cold-start time: AMC must first rebuild or refresh its own index. The benchmark uses one worker.

This project was scaffolded with [`create-obsidian-plugin`](https://github.com/mnaoumov/create-obsidian-plugin). Run `npx @mnaoumov/create-obsidian-plugin` again in the project directory to update configuration.

## Pull Requests

- Ensure the checks the project defines above still pass.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for your commit messages.
