import { useState } from 'react';
import { suggestEmailFix } from '../utils/emailTypos';

/**
 * The "did you mean …@gmail.com?" check for a form that sends mail to the
 * address typed into it.
 *
 * The hint shows when the field is left, and the form's submit is held back
 * once per address so it cannot be missed. Pressing again sends the address as
 * typed: an unusual domain may well be right, and only its owner knows.
 */
export function useEmailTypoCheck(email: string, setEmail: (value: string) => void) {
  const [hint, setHint] = useState<string | null>(null);
  const [heldFor, setHeldFor] = useState<string | null>(null);

  return {
    hint,
    /** Submit has already been held for this address; the next press goes through. */
    held: hint !== null && heldFor === email.trim(),
    onChangeText: (text: string) => {
      setEmail(text);
      setHint(null);
    },
    onBlur: () => setHint(suggestEmailFix(email)),
    /** Call first in submit: true means stop here, the hint is now showing. */
    holdSubmit: (): boolean => {
      const suggestion = suggestEmailFix(email);
      if (!suggestion || heldFor === email.trim()) return false;
      setHint(suggestion);
      setHeldFor(email.trim());
      return true;
    },
    accept: () => {
      if (hint) setEmail(hint);
      setHint(null);
      setHeldFor(null);
    },
  };
}
