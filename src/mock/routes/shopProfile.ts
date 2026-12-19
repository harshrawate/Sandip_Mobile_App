import type { ShopProfile } from "../../api/types";
import { normalizePhone } from "../../lib/format";
import { ADMIN, type Router } from "../router";
import { bodyObject, fieldError, unprocessable, wrongType, type FieldError } from "../validation";
import { uploadedImage } from "./products";

type TextKey = Exclude<keyof ShopProfile, "owner_photo_url">;

// Same fields and limits as backend/app/schemas/shop_profile.py (ShopProfileUpdate).
const LIMITS: Record<TextKey, number> = {
  shop_name: 120, tagline: 160, phone: 30, whatsapp: 30, address: 500, hours: 200, map_url: 500,
  about_text: 3000, owner_name: 120, owner_role: 80, owner_message: 1500,
};
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/;

function mapUrlOk(v: string): boolean {
  if (/\s/.test(v)) return false;
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)/i.exec(v);
  if (!m || !["http", "https"].includes(m[1].toLowerCase())) return false;
  return m[2].replace(/^[^@]*@/, "").replace(/:\d*$/, "") !== "";
}

/** Validates a PATCH/PUT body like `ShopProfileUpdate`: strips, rejects control characters, normalises phones. */
function parseUpdate(body: unknown): Partial<Record<TextKey, string>> {
  const b = bodyObject(body);
  const errors: FieldError[] = [];
  const out: Partial<Record<TextKey, string>> = {};
  for (const key of Object.keys(b)) {
    if (!(key in LIMITS)) errors.push(fieldError(["body", key], "Extra inputs are not permitted", "extra_forbidden"));
  }
  for (const key of Object.keys(LIMITS) as TextKey[]) {
    const raw = b[key];
    if (raw === undefined || raw === null) continue; // null means "leave unchanged"
    if (typeof raw !== "string") {
      errors.push(wrongType(key, "string"));
      continue;
    }
    if (raw.length > LIMITS[key]) {
      errors.push(fieldError(["body", key], `String should have at most ${LIMITS[key]} characters`, "string_too_long"));
      continue;
    }
    if (CONTROL.test(raw)) {
      errors.push(fieldError(["body", key], "Value error, Invalid characters"));
      continue;
    }
    const v = raw.trim();
    if ((key === "phone" || key === "whatsapp") && v) {
      const n = normalizePhone(v);
      if (n === null) errors.push(fieldError(["body", key], "Value error, Invalid phone number"));
      else out[key] = n;
    } else if (key === "map_url" && v && !mapUrlOk(v)) {
      errors.push(fieldError(["body", key], "Value error, Map link must be an http(s) URL"));
    } else out[key] = v;
  }
  if (errors.length) throw unprocessable(errors);
  return out;
}

/** Mirrors the admin side of backend/app/routers/shop_profile.py (the public read lives in routes/public.ts). */
export function registerShopProfileRoutes(r: Router): void {
  r.register("GET", "/api/admin/shop-profile", ({ db }) => db.profile, { roles: ADMIN });

  const update = ({ db, body }: { db: { profile: ShopProfile }; body: unknown }): ShopProfile => {
    const upd = parseUpdate(body);
    for (const [k, v] of Object.entries(upd) as [TextKey, string][]) {
      db.profile[k] = k === "owner_role" && !v ? "Owner" : v;
    }
    return db.profile;
  };
  r.register("PATCH", "/api/admin/shop-profile", update, { roles: ADMIN });
  r.register("PUT", "/api/admin/shop-profile", update, { roles: ADMIN });

  r.register(
    "POST",
    "/api/admin/shop-profile/owner-photo",
    ({ db, body }) => {
      const file = uploadedImage(body);
      // The picked local URI stands in for the stored file until the app reloads.
      db.profile.owner_photo_url = file.uri;
      return db.profile;
    },
    { roles: ADMIN },
  );

  r.register(
    "DELETE",
    "/api/admin/shop-profile/owner-photo",
    ({ db }) => {
      db.profile.owner_photo_url = null;
      return null;
    },
    { roles: ADMIN },
  );
}
