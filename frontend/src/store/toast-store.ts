import { create } from "zustand";

export type ToastAction = { label: string; href: string } | { label: string; onClick: () => void };

export type Toast = {
  id: number;
  message: string;
  action?: ToastAction;
};

type ToastState = {
  toast: Toast | null;
  show: (message: string, action?: ToastAction) => void;
  /** Dismisses the given toast (ignored if a newer one replaced it), or the current one. */
  dismiss: (id?: number) => void;
};

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toast: null,
  show: (message, action) => set({ toast: { id: nextId++, message, action } }),
  dismiss: (id) => set((state) => (id === undefined || state.toast?.id === id ? { toast: null } : state))
}));

export const showToast = (message: string, action?: ToastAction) =>
  useToastStore.getState().show(message, action);
