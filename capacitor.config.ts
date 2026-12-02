import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "it.braco.easyd8",
  appName: "Easy-D8",
  webDir: "dist",
  backgroundColor: "#0b0710",
  loggingBehavior: "debug",
  android: { allowMixedContent: false },
  experimental: {
    ios: { spm: { swiftToolsVersion: "6.1" } },
  },
};

export default config;
