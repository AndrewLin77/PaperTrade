// CommentComposer — a text box with its button: "Add a comment" / Post (Figure 3.8), and reused for
// Reply and for editing (Save / Cancel). Blank or over-long text is refused here, and again by the server.
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { LIMITS, validateComment } from '@wolfiehood/shared';
import { ApiError } from '../../api/ApiClient';
import { count } from '../../lib/format';

interface Props {
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  initial?: string;
  rows?: number;
  autoFocus?: boolean;
  /** Called with the trimmed text; a rejection is shown under the box. */
  onSubmit(body: string): Promise<void>;
  onCancel?(): void;
}

export default function CommentComposer({ placeholder, submitLabel, busyLabel, initial = '', rows = 2, autoFocus, onSubmit, onCancel }: Props) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (autoFocus) box.current?.focus(); }, [autoFocus]);

  const tooLong = body.trim().length > LIMITS.commentMax;
  const left = LIMITS.commentMax - body.trim().length;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const problem = validateComment(body);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body.trim());
      setBody(initial === '' ? '' : body);
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields.body ?? err.message) : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  // Ctrl+Enter posts; Escape cancels an edit or reply.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void submit(); }
    else if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
  };

  const shownError = error ?? (tooLong ? `A comment must be at most ${count(LIMITS.commentMax)} characters.` : null);
  return (
    <form className="comment-composer" onSubmit={submit} noValidate>
      <textarea
        ref={box}
        id={id}
        className={`input textarea${shownError ? ' input-invalid' : ''}`}
        rows={rows}
        placeholder={placeholder}
        aria-label={placeholder}
        value={body}
        disabled={busy}
        onChange={(e) => { setBody(e.target.value); setError(null); }}
        onKeyDown={onKey}
        aria-invalid={shownError ? true : undefined}
        aria-describedby={`${id}-msg`}
      />
      <div className="comment-composer-foot">
        <p id={`${id}-msg`} className={shownError ? 'field-error' : 'field-hint'} role={shownError ? 'alert' : undefined}>
          {shownError ?? (left < 100 ? `${count(left)} characters left` : '')}
        </p>
        <div className="comment-composer-buttons">
          {onCancel && <button type="button" className="btn btn-secondary btn-small" onClick={onCancel} disabled={busy}>Cancel</button>}
          <button type="submit" className="btn btn-primary btn-small" disabled={busy || body.trim() === '' || tooLong}>
            {busy ? busyLabel : submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
