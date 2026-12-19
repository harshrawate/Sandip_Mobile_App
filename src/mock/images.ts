import type { ImageSourcePropType } from "react-native";

/** Scheme of bundled demo images; `resolveMediaUrl` turns these into a renderable URI. */
export const DEMO_SCHEME = "asset://demo/";

export const demoUrl = (file: string): string => `${DEMO_SCHEME}${file}`;

// Metro needs literal require() paths, so every bundled image is listed here.
const ASSETS: Record<string, ImageSourcePropType> = {
  "samsung-galaxy-m35-5g.png": require("../../assets/demo/samsung-galaxy-m35-5g.png"),
  "redmi-note-13-pro.png": require("../../assets/demo/redmi-note-13-pro.png"),
  "realme-narzo-70-pro.png": require("../../assets/demo/realme-narzo-70-pro.png"),
  "vivo-t3-5g.png": require("../../assets/demo/vivo-t3-5g.png"),
  "apple-iphone-15.png": require("../../assets/demo/apple-iphone-15.png"),
  "boat-airdopes-141-earbuds.png": require("../../assets/demo/boat-airdopes-141-earbuds.png"),
  "mi-20w-fast-charger.png": require("../../assets/demo/mi-20w-fast-charger.png"),
  "shockproof-back-cover.png": require("../../assets/demo/shockproof-back-cover.png"),
  "ambrane-10000-mah-power-bank.png": require("../../assets/demo/ambrane-10000-mah-power-bank.png"),
  "lg-242-l-double-door-refrigerator.png": require("../../assets/demo/lg-242-l-double-door-refrigerator.png"),
  "samsung-7-kg-front-load-washing-machine.png": require("../../assets/demo/samsung-7-kg-front-load-washing-machine.png"),
  "mi-43-inch-4k-led-smart-tv.png": require("../../assets/demo/mi-43-inch-4k-led-smart-tv.png"),
  "offer-1.png": require("../../assets/demo/offer-1.png"),
  "offer-2.png": require("../../assets/demo/offer-2.png"),
  "offer-3.png": require("../../assets/demo/offer-3.png"),
  "owner.png": require("../../assets/demo/owner.png"),
};

export const DEMO_IMAGE_FILES = Object.keys(ASSETS);

/** The bundled asset module for `asset://demo/<file>` (or a bare file name), if any. */
export function demoAsset(urlOrFile: string): ImageSourcePropType | undefined {
  const file = urlOrFile.startsWith(DEMO_SCHEME) ? urlOrFile.slice(DEMO_SCHEME.length) : urlOrFile;
  return ASSETS[file];
}
