import { useSyncExternalStore } from "react";

const subscribe = (callback) => {
  document.addEventListener("visibilitychange", callback);

  return () => document.removeEventListener("visibilitychange", callback);
};

const isVisible = () => document.visibilityState !== "hidden";

export const useDocumentVisible = () => useSyncExternalStore(subscribe, isVisible, () => true);
