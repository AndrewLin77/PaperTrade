// ToastStack — shows the toast queue in the corner; screen readers announce each one.
import { useToast } from '../../state/ToastContext';

export default function ToastStack() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span>{t.message}</span>
          <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
