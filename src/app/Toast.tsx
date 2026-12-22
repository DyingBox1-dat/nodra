import { useUi } from '../state/ui';

export function Toast() {
  const toast = useUi((s) => s.toast);
  return (
    <div role="status" aria-live="polite" className="toast-area">
      {toast && (
        <div key={toast.id} className="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
