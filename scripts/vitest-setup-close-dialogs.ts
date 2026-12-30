/// <reference types="obsidian-integration-testing/vitest/typings" />

/*
 * Keeps a dialog one test left open away from the tests after it.
 *
 * All integration files of a project share one Obsidian, and an open dialog blocks more than the clicks under it: the
 * key service answers one change at a time, so an unanswered dialog also stops every key from being read or written.
 *
 * The test that leaves a dialog open fails, naming the dialog. The dialog is closed only before the NEXT test, because
 * the harness takes the failure screenshot after the `afterEach` hooks, and that screenshot has to show it.
 */

import { evalInObsidian } from 'obsidian-integration-testing';
import {
  afterEach,
  beforeEach,
  expect
} from 'vitest';

beforeEach(async () => {
  await evalInObsidian({
    async callback({ lib: { waitUntil } }): Promise<void> {
      await waitUntil({
        message: 'the dialogs left open by an earlier test to close',
        predicate: () => {
          // One at a time, the top one first: closing a dialog can open the next one that was waiting for it.
          const container = [...document.querySelectorAll('.modal-container')].at(-1);
          // A suggester has no close button, only its background.
          container?.querySelector<HTMLElement>('.modal-header-button, .modal-bg')?.click();
          return !container;
        }
      });
    }
  });
});

afterEach(async () => {
  const openDialogs = await evalInObsidian({
    callback(): string[] {
      return [...document.querySelectorAll('.modal-container')].map((container) => container.textContent);
    }
  });
  expect(openDialogs, 'The test left a dialog open').toEqual([]);
});
