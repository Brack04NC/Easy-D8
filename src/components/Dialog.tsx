import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "./ui";

export function Modal({ className, labelledBy, onClose, children }: {
  className: string;
  labelledBy: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-dialog-focus]")?.focus({ preventScroll: true });

    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={ref} className={className} aria-labelledby={labelledBy} onCancel={event => {
    event.preventDefault();
    onClose?.();
  }}>
    {children}
  </dialog>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  return <Modal className="real-dialog" labelledBy={titleId} onClose={onClose}>
    <header><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label="Chiudi" onClick={onClose}><Icon name="close" /></button></header>
    {children}
  </Modal>;
}
