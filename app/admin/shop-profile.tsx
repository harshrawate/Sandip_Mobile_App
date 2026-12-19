import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useVisitKey } from "../../src/admin/catalogUi";
import { useApi } from "../../src/api/ApiProvider";
import type { ShopProfile } from "../../src/api/types";
import { RequireRole } from "../../src/auth/RequireRole";
import { Button } from "../../src/components/Button";
import { ErrorRetry } from "../../src/components/ErrorRetry";
import { PageLoader } from "../../src/components/Loader";
import { PhotoPicker, type PickedPhoto } from "../../src/components/PhotoPicker";
import { ScreenContainer } from "../../src/components/ScreenContainer";
import { TextField } from "../../src/components/TextField";
import { useFetch } from "../../src/hooks/useFetch";
import { errorMessage } from "../../src/lib/errors";
import { normalizePhone } from "../../src/lib/format";
import { refreshShopProfile } from "../../src/shop/ShopProfileContext";
import { colors, font, spacing } from "../../src/theme";

export default function ShopProfileAdmin() {
  return (
    <RequireRole role="admin">
      <ShopProfileScreen />
    </RequireRole>
  );
}

function ShopProfileScreen() {
  const api = useApi();
  const visit = useVisitKey();
  const state = useFetch<ShopProfile>(() => api.get<ShopProfile>("/api/admin/shop-profile"), [api, visit]);
  return (
    <ScreenContainer>
      <Text accessibilityRole="header" style={styles.title}>
        Shop profile
      </Text>
      {state.error && state.data === null ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load the shop profile.")} onRetry={state.reload} />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <ProfileForm key={visit} initial={state.data} />
      )}
    </ScreenContainer>
  );
}

type TextKey = Exclude<keyof ShopProfile, "owner_photo_url">;
const LIMIT: Record<TextKey, number> = {
  shop_name: 120, tagline: 160, phone: 30, whatsapp: 30, address: 500, hours: 200, map_url: 500,
  about_text: 3000, owner_name: 120, owner_role: 80, owner_message: 1500,
};
const KEYS = Object.keys(LIMIT) as TextKey[];

function validMapUrl(v: string): boolean {
  return /^https?:\/\/[^\s/?#@]+/i.test(v) && !/\s/.test(v);
}

function ProfileForm({ initial }: { initial: ShopProfile }) {
  const api = useApi();
  const [values, setValues] = useState<Record<TextKey, string>>(() => Object.fromEntries(KEYS.map((k) => [k, initial[k] ?? ""])) as Record<TextKey, string>);
  const [photo, setPhoto] = useState<string | null>(initial.owner_photo_url);
  const [errors, setErrors] = useState<Partial<Record<TextKey, string>>>({});
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const set = (k: TextKey) => (v: string) => setValues((cur) => ({ ...cur, [k]: v }));
  const say = (m: string, bad = false) => {
    setMessage(m);
    setFailed(bad);
  };

  function validate(): Partial<Record<TextKey, string>> {
    const e: Partial<Record<TextKey, string>> = {};
    for (const k of KEYS) if (values[k].length > LIMIT[k]) e[k] = `Can be at most ${LIMIT[k]} characters.`;
    for (const k of ["phone", "whatsapp"] as const) {
      if (values[k].trim() && normalizePhone(values[k].trim()) === null) e[k] = "Enter a valid 10-digit Indian mobile number.";
    }
    if (values.map_url.trim() && !validMapUrl(values.map_url.trim())) e.map_url = "Map link must be an http(s) URL.";
    return e;
  }

  async function save() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    say("");
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = Object.fromEntries(KEYS.map((k) => [k, values[k].trim()]));
      const saved = await api.patch<ShopProfile>("/api/admin/shop-profile", body);
      setValues(Object.fromEntries(KEYS.map((k) => [k, saved[k] ?? ""])) as Record<TextKey, string>);
      refreshShopProfile();
      say("Shop profile saved.");
    } catch (err) {
      say(errorMessage(err, "Could not save. Check your connection and try again."), true);
    }
    setBusy(false);
  }

  async function pick(picked: PickedPhoto[]) {
    const p = picked[0];
    if (!p || photoBusy) return;
    setPhotoBusy(true);
    say("");
    try {
      const res = await api.upload<ShopProfile>("/api/admin/shop-profile/owner-photo", {
        files: [{ name: "file", uri: p.uri, mime: p.mime, filename: p.filename }],
      });
      setPhoto(res.owner_photo_url);
      refreshShopProfile();
      say("Owner photo updated.");
    } catch (err) {
      say(errorMessage(err, "Could not upload the photo. Check your connection and try again."), true);
    }
    setPhotoBusy(false);
  }

  async function removePhoto() {
    if (photoBusy) return;
    setPhotoBusy(true);
    say("");
    try {
      await api.del("/api/admin/shop-profile/owner-photo");
      setPhoto(null);
      refreshShopProfile();
      say("Owner photo removed.");
    } catch (err) {
      say(errorMessage(err, "Could not remove the photo."), true);
    }
    setPhotoBusy(false);
  }

  const field = (k: TextKey, label: string, extra: object = {}) => (
    <TextField label={label} value={values[k]} onChangeText={set(k)} error={errors[k]} maxLength={LIMIT[k]} {...extra} />
  );
  const multi = { multiline: true, style: styles.multiline, textAlignVertical: "top" as const };

  return (
    <View>
      {field("shop_name", "Shop name")}
      {field("tagline", "Tagline")}
      {field("phone", "Phone", { keyboardType: "phone-pad", placeholder: "10-digit mobile number" })}
      {field("whatsapp", "WhatsApp", { keyboardType: "phone-pad", placeholder: "10-digit mobile number" })}
      {field("address", "Address", multi)}
      {field("hours", "Opening hours")}
      {field("map_url", "Map link", { keyboardType: "url", autoCapitalize: "none", autoCorrect: false, placeholder: "https://..." })}
      {field("about_text", "About text", { ...multi, style: styles.tall })}
      <Text accessibilityRole="header" style={styles.section}>
        Owner
      </Text>
      {field("owner_name", "Owner name")}
      {field("owner_role", "Owner role")}
      {field("owner_message", "Owner message", multi)}
      <Text style={styles.label}>Owner photo</Text>
      <PhotoPicker photos={photo ? [{ key: "owner", uri: photo }] : []} onPick={pick} onRemove={removePhoto} />
      {photoBusy ? <Text style={styles.hint}>Updating photo...</Text> : null}
      {message ? (
        <Text accessibilityRole="alert" style={[styles.msg, failed ? styles.err : styles.ok]}>
          {message}
        </Text>
      ) : null}
      <View style={styles.save}>
        <Button title="Save" busy={busy} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.xl, fontWeight: "700", color: colors.green700, marginBottom: spacing.lg },
  section: { fontSize: font.lg, fontWeight: "700", color: colors.ink, marginTop: spacing.md, marginBottom: spacing.md },
  label: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.xs },
  multiline: { minHeight: 96, paddingTop: spacing.md },
  tall: { minHeight: 160, paddingTop: spacing.md },
  hint: { fontSize: font.sm, color: colors.muted, marginTop: spacing.sm },
  msg: { fontSize: font.sm, marginTop: spacing.md },
  err: { color: colors.danger },
  ok: { color: colors.green700 },
  save: { marginTop: spacing.lg, marginBottom: spacing.xl },
});
