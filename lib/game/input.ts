/** Shared input rules for both town renderers. */

/** True when a key event comes from a text field, so game controls stay out of the way of typing. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || !!el.isContentEditable;
}

export const MOVE_KEYS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'] as const;
export const ACT_KEYS = ['e', 'enter'] as const;
/** Space makes the companion hop (the right mouse button does too, in the 3D town). */
export const JUMP_KEYS = [' '] as const;
