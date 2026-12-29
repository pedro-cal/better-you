import "dotenv/config";
import type { ExpoConfig } from "expo/config";

export default (): ExpoConfig => ({
  name: "BetterYou",
  slug: "betteryou",
  scheme: "betteryou",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "automatic",
  ios: { supportsTablet: true },
  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon.png",
      backgroundColor: "#ffffff",
    },
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  extra: {
    API_BASE_URL: process.env.API_BASE_URL ?? "http://10.0.2.2:3000",
    ENV: process.env.APP_ENV ?? "dev",
  },
  plugins: [
    "expo-router",
    "expo-notifications",
    "expo-font",
    "expo-web-browser",
    "expo-localization",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        resizeMode: "contain",
        backgroundColor: "#ffffff",
      },
    ],
    "expo-status-bar",
    [
      "expo-audio",
      {
        microphonePermission: "Allow BetterYou to access your microphone for voice messages.",
      },
    ],
    "expo-asset",
  ],
  experiments: {
    typedRoutes: true,
  },
});
