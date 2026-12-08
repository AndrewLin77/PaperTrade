// DescriptionField — the list's description in the Edit List Modal, with its character limit.
import { useId } from 'react';
import { LIMITS } from '@wolfiehood/shared';
import { count } from '../../lib/format';

interface Props {
  value: string;
  error?: string;
  onChange(value: string): void;
  onBlur(): void;
}

export default function DescriptionField({ value, error, onChange, onBlur }: Props) {
  const id = useId();
  const left = LIMITS.descriptionMax - value.length;
  return (
    <div className={`field${error ? ' field-invalid' : ''}`}>
      <label htmlFor={id}>Description</label>
      <textarea
        id={id}
        className="input textarea"
        rows={3}
        placeholder="What do these stocks have in common? (optional)"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>
        {error ?? (left < 200 ? `${count(left)} characters left` : '')}
      </p>
    </div>
  );
}
