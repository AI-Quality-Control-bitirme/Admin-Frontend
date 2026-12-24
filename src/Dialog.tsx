import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

/** Open for as long as it is rendered. */
export function Dialog({ title, onClose, actions, children }: {
  title: string; onClose: () => void; actions: ReactNode; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-top">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="icon-button" aria-label="Kapat" onClick={onClose}><Icon name="close" /></button>
    </div>
    {children}
    <div className="dialog-actions">
      <button type="button" className="secondary" onClick={onClose}>Vazgeç</button>
      {actions}
    </div>
  </dialog>;
}
