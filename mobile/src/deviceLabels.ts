import type { Platform, SavedDevice } from "./types";

export const platformLabel = (platform: Platform): string => {
  switch (platform) {
    case "mac":
      return "Mac";
    case "windows":
      return "Windows";
    default:
      return "Desconhecido";
  }
};

export const savedDeviceLabel = (device: SavedDevice): string =>
  device.alias?.trim() || device.name;