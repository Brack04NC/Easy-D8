import { useEffect, useRef } from "react";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { App } from "@capacitor/app";

export function useAndroidBack(onBack: () => boolean) {
  const current = useRef(onBack);
  useEffect(() => { current.current = onBack; }, [onBack]);
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    let listener: PluginListenerHandle | undefined;
    void App.addListener("backButton", () => {
      if (!current.current()) void App.minimizeApp();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else listener = handle;
    });
    return () => { disposed = true; void listener?.remove(); };
  }, []);
}
