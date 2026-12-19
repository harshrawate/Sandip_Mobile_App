import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useApi } from "../api/ApiProvider";
import type { ShopProfile } from "../api/types";
import {
  ABOUT_TEXT,
  SHOP_ADDRESS,
  SHOP_HOURS,
  SHOP_MAP_URL,
  SHOP_NAME,
  SHOP_PHONE,
  SHOP_PHONE_DISPLAY,
  SHOP_TAGLINE,
  SHOP_WHATSAPP,
} from "../shopConfig";

/** Ready-to-use shop details: profile fields when valid, `shopConfig` placeholders otherwise. */
export interface ShopDetails {
  name: string;
  tagline: string;
  /** Dial format for tel: (+91XXXXXXXXXX). */
  phone: string;
  phoneDisplay: string;
  /** Digits only with country code, for wa.me. */
  whatsapp: string;
  address: string;
  hours: string;
  /** Always http(s). */
  mapUrl: string;
  aboutText: string;
}

const SAFE_URL = /^https?:\/\//i;
const TEN = /^[6-9]\d{9}$/;

function tenDigits(v: string | undefined): string {
  const d = (v ?? "").replace(/\D/g, "");
  const ten = d.length > 10 ? d.slice(-10) : d;
  return TEN.test(ten) ? ten : "";
}

export function resolveProfile(p: Partial<ShopProfile> | null): ShopDetails {
  const phone = tenDigits(p?.phone);
  const wa = tenDigits(p?.whatsapp) || phone;
  return {
    name: p?.shop_name?.trim() || SHOP_NAME,
    tagline: p?.tagline?.trim() || SHOP_TAGLINE,
    phone: phone ? `+91${phone}` : SHOP_PHONE,
    phoneDisplay: phone ? `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` : SHOP_PHONE_DISPLAY,
    whatsapp: wa ? `91${wa}` : SHOP_WHATSAPP,
    address: p?.address?.trim() || SHOP_ADDRESS,
    hours: p?.hours?.trim() || SHOP_HOURS,
    mapUrl: SAFE_URL.test(p?.map_url ?? "") ? p!.map_url! : SHOP_MAP_URL,
    aboutText: p?.about_text?.trim() || ABOUT_TEXT,
  };
}

// Only successes are cached, so a failed fetch is retried on the next mount.
let cached: ShopDetails | null = null;

export function __resetShopProfileForTests(): void {
  cached = null;
}

interface Value {
  profile: ShopDetails;
  loading: boolean;
}

const FALLBACK: ShopDetails = resolveProfile(null);
const Ctx = createContext<Value>({ profile: FALLBACK, loading: false });

export function ShopProfileProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const [profile, setProfile] = useState<ShopDetails>(cached ?? FALLBACK);
  const [loading, setLoading] = useState(cached === null);

  useEffect(() => {
    if (cached) return;
    let alive = true;
    api.get<ShopProfile>("/api/shop-profile").then(
      (p) => {
        cached = resolveProfile(p);
        if (alive) {
          setProfile(cached);
          setLoading(false);
        }
      },
      () => {
        if (alive) setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  return <Ctx.Provider value={{ profile, loading }}>{children}</Ctx.Provider>;
}

export function useShopProfile(): Value {
  return useContext(Ctx);
}
