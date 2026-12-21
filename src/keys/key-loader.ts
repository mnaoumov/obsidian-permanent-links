import { noopAsync } from '@mnaoumov/typescript-lib/function';

interface KeyLoaderConstructorParams {
  // Called once per failed attempt; the attempt's held events stay held for the next one.
  readonly onFailed: (error: unknown) => void;
  // Called once, after the first successful load and the replay of the events held until then.
  readonly onLoaded: () => Promise<void>;
  // Called for a held event that fails when it is replayed; the replay carries on with the next one.
  readonly reportError: (error: unknown) => void;
  readonly runLoad: () => Promise<void>;
}

type KeyLoaderState = 'failed' | 'idle' | 'loaded' | 'loading';

/**
Loads the key store and holds vault events until it has loaded, so a failed load neither loses events nor rethrows in every handler.
*/
export class KeyLoader {
  private readonly heldActions: (() => Promise<void>)[] = [];
  private loading: Promise<boolean> | undefined;
  private readonly params: KeyLoaderConstructorParams;
  private state: KeyLoaderState = 'idle';

  public constructor(params: KeyLoaderConstructorParams) {
    this.params = params;
  }

  /**
  Runs a vault event's action now when the keys are loaded, otherwise holds it for replay after the load succeeds.

  @param action - The event's action.
  @returns The action's own promise when it runs now, otherwise a resolved one.
  */
  public handle(action: () => Promise<void>): Promise<void> {
    if (this.state === 'loaded') {
      return action();
    }
    this.heldActions.push(action);
    return noopAsync();
  }

  /**
  Starts a load attempt, or joins the one in progress.

  @returns Whether the keys are loaded.
  */
  public load(): Promise<boolean> {
    if (this.state === 'loaded') {
      return Promise.resolve(true);
    }
    this.loading ??= this.loadImpl().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async loadImpl(): Promise<boolean> {
    this.state = 'loading';
    try {
      await this.params.runLoad();
    } catch (error) {
      this.state = 'failed';
      this.params.onFailed(error);
      return false;
    }
    // Events that arrive during the replay join the end of the list, so they still run in arrival order.
    let action = this.heldActions.shift();
    while (action) {
      try {
        await action();
      } catch (error) {
        this.params.reportError(error);
      }
      action = this.heldActions.shift();
    }
    this.state = 'loaded';
    await this.params.onLoaded();
    return true;
  }
}
