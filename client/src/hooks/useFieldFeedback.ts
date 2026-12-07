// useFieldFeedback — when to show a field's error: as soon as the user has typed in it or left it
// (Figure 3.3), and the server's verdict on a field until the user changes that field again.
import { useCallback, useState } from 'react';
import type { FieldErrors } from '@wolfiehood/shared';

export function useFieldFeedback() {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [server, setServer] = useState<FieldErrors>({});

  const blur = useCallback((field: string) => setTouched((t) => (t[field] ? t : { ...t, [field]: true })), []);

  const changed = useCallback((field: string) => {
    blur(field);
    setServer((s) => {
      if (!(field in s)) return s;
      const { [field]: _gone, ...rest } = s;
      return rest;
    });
  }, [blur]);

  const show = useCallback(
    (errors: FieldErrors, field: string): string | undefined => server[field] ?? (touched[field] ? errors[field] : undefined),
    [server, touched],
  );

  return { blur, changed, show, serverErrors: server, setServerErrors: setServer };
}
