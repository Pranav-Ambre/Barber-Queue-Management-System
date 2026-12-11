import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./ui";

export default function useConfirmDialog() {
  const [request, setRequest] = useState(null);
  const resolveRef = useRef(null);

  const confirm = useCallback((message, options = {}) => new Promise((resolve) => {
    resolveRef.current?.(false);
    resolveRef.current = resolve;
    setRequest({
      message,
      title: options.title || "Please confirm",
      confirmLabel: options.confirmLabel || "Confirm",
      danger: options.danger !== false,
    });
  }), []);

  const settle = useCallback((result) => {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setRequest(null);
    resolve?.(result);
  }, []);

  useEffect(() => () => {
    resolveRef.current?.(false);
    resolveRef.current = null;
  }, []);

  const dialog = request ? (
    <Modal
      title={request.title}
      size="compact"
      closeLabel="Cancel"
      onClose={() => settle(false)}
      actions={
        <button
          type="button"
          className={`app-modal-primary${request.danger ? " is-danger" : ""}`}
          onClick={() => settle(true)}
        >
          {request.confirmLabel}
        </button>
      }
    >
      <p className="app-confirm-message">{request.message}</p>
    </Modal>
  ) : null;

  return { confirm, dialog };
}
