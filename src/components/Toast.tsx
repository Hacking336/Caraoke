"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

type ToastType = "success" | "error" | "info";
type ToastItem = { id: number; message: string; type: ToastType };

const ToastContext = createContext<{ toast: (message: string, type?: ToastType) => void }>({
  toast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

const STYLES: Record<ToastType, string> = {
  success: "border-emerald-400/40 bg-[#0c1b22]/95 text-emerald-100",
  error: "border-rose-400/45 bg-[#230c17]/95 text-rose-100",
  info: "border-violet-400/40 bg-[#140f2c]/95 text-violet-100",
};
const ICONS: Record<ToastType, string> = { success: "check", error: "alert", info: "info" };
const ICON_COLORS: Record<ToastType, string> = { success: "text-emerald-300", error: "text-rose-300", info: "text-violet-300" };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, type: ToastType = "success") => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => remove(id), 4800);
    },
    [remove]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[200] flex w-[min(92vw,380px)] flex-col gap-2" role="status" aria-live="polite">
        {items.map((item) => (
          <div
            key={item.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-2xl backdrop-blur-md ${STYLES[item.type]}`}
          >
            <Icon name={ICONS[item.type]} size={18} className={`mt-0.5 shrink-0 ${ICON_COLORS[item.type]}`} />
            <p className="flex-1 leading-snug">{item.message}</p>
            <button type="button" onClick={() => remove(item.id)} className="opacity-60 hover:opacity-100" aria-label="Dismiss">
              <Icon name="x" size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
