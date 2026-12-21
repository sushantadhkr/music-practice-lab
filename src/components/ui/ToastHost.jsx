import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  default: Info,
};

export default function ToastHost() {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    const onToast = (event) => {
      const detail = event.detail || {};
      if (!detail.message) return;
      const id = detail.id ?? Date.now() + Math.random();
      const toast = { id, message: detail.message, tone: detail.tone || "default" };
      setToasts((prev) => [...prev.slice(-2), toast]);
      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        timersRef.current.delete(id);
      }, 2400);
      timersRef.current.set(id, timer);
    };
    window.addEventListener("mpl:toast", onToast);
    const timers = timersRef.current;
    return () => {
      window.removeEventListener("mpl:toast", onToast);
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone] || Info;
        return (
          <div key={toast.id} className={`toast ${toast.tone}`}>
            <Icon size={15} />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
