import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "it.braco.easyd8",
  appName: "Easy-D8",
  webDir: "dist",
  backgroundColor: "#0b0710",
  loggingBehavior: "debug",
  android: { allowMixedContent: false },
  plugins: {
    FirebaseAuthentication: { skipNativeAuth: true, providers: ["google.com"] },
  },
  experimental: {
    ios: { spm: {
      packageOptions: { "@capacitor-firebase/authentication": { symlink: true } },
      swiftToolsVersion: "6.1",
      packageTraits: { "@capacitor-firebase/authentication": ["Google"] },
    } },
  },
};

export default config;
