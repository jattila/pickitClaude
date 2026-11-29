import { Keyboard } from 'react-native';
import { useUiStore } from '../store/uiStore';

let running = 0;
let lastId = 0;

/**
 * Runs an operation that waits on the server behind BusyOverlay, which blocks
 * the screen and says what is happening until it is done.
 *
 * The result and any error pass through unchanged, so callers keep their own
 * error handling. With operations nested, the overlay stays until the last one
 * is done.
 */
export async function withBusy<T>(label: string, task: () => Promise<T>): Promise<T> {
  // The overlay takes the touches, but not the keys: a field still focused
  // underneath could go on being typed into.
  Keyboard.dismiss();
  running += 1;
  lastId += 1;
  useUiStore.getState().setBusy({ id: lastId, label });
  try {
    return await task();
  } finally {
    running -= 1;
    if (running === 0) useUiStore.getState().setBusy(null);
  }
}
