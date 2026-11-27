import { useEffect } from 'react';

/** Opens a native <dialog> as a modal (focus trap, backdrop, Escape) and closes it on unmount. */
export function useModal(ref) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    try {
      dialog.showModal?.();
    } catch {
      // already open
    }
    if (!dialog.open) dialog.setAttribute('open', '');
    return () => {
      try {
        dialog.close?.();
      } catch {
        // already closed
      }
    };
  }, [ref]);
}
