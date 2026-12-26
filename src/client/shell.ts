/**
 * The iPhone app round the game (folder app/). It is a shell in Swift that carries every file of the game inside and does what a page can't: tremble, hold the picture sideways, and keep the save in a file of its own.
 * In a browser there is no shell, and nothing here does anything.
 */
interface Native { isNativePlatform?(): boolean; nativePromise?(plugin: string, method: string, options: object): Promise<unknown> }
const cap = typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Native }).Capacitor;
export const app = !!cap?.isNativePlatform?.() && !!cap.nativePromise;
const tell = (method: string, options: object = {}): void => { if (app) cap!.nativePromise!("Shell", method, options).catch((e: unknown) => console.warn("shell", method, e)); };
export const shell = {
  /** What the hands feel now, both 0 to 1: a deep shake and a fine buzz. It fades by itself unless it is said again. */ feel: (strong: number, weak: number): void => tell("feel", { strong, weak }),
  /** One hard knock, 0 to 1. */ knock: (k: number): void => tell("knock", { k }),
  /** Holds the picture sideways, or lets it turn with the phone. */ wide: (on: boolean): void => tell("wide", { on }),
  /** The screen stays on. */ awake: (on: boolean): void => tell("awake", { on }),
  /** The save, for the file. An empty text takes the file away. The shell puts it back before the game starts if the web view has lost its own copy. */ keep: (save: string): void => tell("keep", { save }),
};
