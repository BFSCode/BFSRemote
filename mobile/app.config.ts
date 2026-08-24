import type { ConfigContext, ExpoConfig } from "expo/config";

type AppVariant = "development" | "preview" | "production";

type VariantConfig = {
  appName: string;
  bundleIdentifier: string;
  packageName: string;
  scheme: string;
};

const OWNER = process.env.EXPO_OWNER ?? "bfscode";
const SLUG = "bfsremote";
const VERSION = "1.0.0";
const BASE_IDENTIFIER = "com.bfscode.bfsremote";
const PROJECT_ID =
  process.env.EXPO_PROJECT_ID ??
  process.env.EAS_PROJECT_ID ??
  "6860e92e-61da-4636-bc48-fbde2efa8eaf";

const VARIANTS: Record<AppVariant, VariantConfig> = {
  development: {
    appName: "BFSRemote Dev",
    bundleIdentifier: `${BASE_IDENTIFIER}.dev`,
    packageName: `${BASE_IDENTIFIER}.dev`,
    scheme: "bfsremote-dev",
  },
  preview: {
    appName: "BFSRemote Preview",
    bundleIdentifier: `${BASE_IDENTIFIER}.preview`,
    packageName: `${BASE_IDENTIFIER}.preview`,
    scheme: "bfsremote-preview",
  },
  production: {
    appName: "BFSRemote",
    bundleIdentifier: BASE_IDENTIFIER,
    packageName: BASE_IDENTIFIER,
    scheme: "bfsremote",
  },
};

const inferVariant = (): AppVariant => {
  const raw =
    process.env.APP_VARIANT ??
    process.env.EAS_BUILD_PROFILE ??
    process.env.EXPO_PUBLIC_APP_VARIANT ??
    "production";

  if (raw === "development" || raw === "preview" || raw === "production") {
    return raw;
  }

  return "production";
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = inferVariant();
  const variantConfig = VARIANTS[variant];

  return {
    ...config,
    name: variantConfig.appName,
    slug: SLUG,
    owner: OWNER,
    version: VERSION,
    orientation: "portrait",
    icon: "./assets/icon.png",
    scheme: variantConfig.scheme,
    userInterfaceStyle: "light",
    runtimeVersion: {
      policy: "fingerprint",
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: variantConfig.bundleIdentifier,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSLocalNetworkUsageDescription:
          "O BFS Remote precisa acessar seu computador na rede local para controlá-lo.",
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: true,
        },
      },
    },
    android: {
      package: variantConfig.packageName,
      versionCode: 1,
      predictiveBackGestureEnabled: false,
      adaptiveIcon: {
        backgroundColor: "#E6F4FE",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
    },
    web: {
      favicon: "./assets/favicon.png",
    },
    plugins: [
      [
        "expo-camera",
        {
          cameraPermission:
            "O BFS Remote usa a câmera para ler o QR code de conexão.",
        },
      ],
      "expo-updates",
      [
        "expo-build-properties",
        {
          android: {
            usesCleartextTraffic: true,
          },
        },
      ],
    ],
    updates: PROJECT_ID
      ? {
          url: `https://u.expo.dev/${PROJECT_ID}`,
        }
      : undefined,
    extra: {
      appVariant: variant,
      eas: PROJECT_ID
        ? {
            projectId: PROJECT_ID,
          }
        : undefined,
    },
  };
};