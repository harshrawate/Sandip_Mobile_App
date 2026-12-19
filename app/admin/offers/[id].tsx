import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { findById, notifyCatalogChanged, SwitchRow, useVisitKey } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { Offer } from "../../../src/api/types";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { PageLoader } from "../../../src/components/Loader";
import { PhotoPicker, type PickedPhoto } from "../../../src/components/PhotoPicker";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { TextField } from "../../../src/components/TextField";
import { useFetch } from "../../../src/hooks/useFetch";
import { errorMessage } from "../../../src/lib/errors";
import { classifyLink } from "../../../src/lib/links";
import { colors, font, spacing } from "../../../src/theme";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (v: string): boolean => DATE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

export default function OfferScreen() {
  const api = useApi();
  const { id } = useLocalSearchParams<{ id: string }>();
  const existingId = id && id !== "new" && /^\d+$/.test(id) ? Number(id) : null;
  const visit = useVisitKey();
  const state = useFetch<Offer | null>(() => (existingId === null ? Promise.resolve(null) : findById<Offer>(api, "/api/admin/offers", existingId)), [api, existingId, visit]);
  return (
    <>
      <BackHeader title={existingId === null ? "Add offer" : "Edit offer"} />
      {state.error ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load the offer.")} onRetry={state.reload} />
      ) : state.loading && state.data === null ? (
        <PageLoader />
      ) : (
        <OfferForm key={`${existingId ?? "new"}-${visit}`} existingId={existingId} initial={state.data} />
      )}
    </>
  );
}

function OfferForm({ existingId, initial }: { existingId: number | null; initial: Offer | null }) {
  const api = useApi();
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [link, setLink] = useState(initial?.link_url ?? "");
  const [startsOn, setStartsOn] = useState(initial?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(initial?.ends_on ?? "");
  const [active, setActive] = useState(initial?.is_active ?? true);
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Edits: once the details are saved, a retry after a failed image upload only re-sends the image.
  const detailsSaved = useRef(false);

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = "Enter a title.";
    else if (title.length > 80) e.title = "Title can be at most 80 characters.";
    if (link.trim() && classifyLink(link) === null) e.link = "Link must start with / (a page in the app) or http:// or https://, with no spaces.";
    const s = startsOn.trim();
    const en = endsOn.trim();
    if (s && !realDate(s)) e.starts = "Use the date format YYYY-MM-DD, like 2026-12-31.";
    if (en && !realDate(en)) e.ends = "Use the date format YYYY-MM-DD, like 2026-12-31.";
    if (!e.starts && !e.ends && s && en && en < s) e.ends = "Ends on must not be before Starts on.";
    if (existingId === null && !picked) e.image = "Choose an image for the offer.";
    return e;
  }

  async function save() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;
    setBusy(true);
    const file = picked ? [{ name: "file", uri: picked.uri, mime: picked.mime, filename: picked.filename }] : [];
    try {
      if (existingId === null) {
        await api.upload<Offer>("/api/admin/offers", {
          fields: { title: title.trim(), link_url: link.trim(), starts_on: startsOn.trim(), ends_on: endsOn.trim(), is_active: String(active) },
          files: file,
        });
      } else {
        if (!detailsSaved.current) {
          await api.patch<Offer>(`/api/admin/offers/${existingId}`, {
            title: title.trim(),
            link_url: link.trim() || null,
            starts_on: startsOn.trim() || null,
            ends_on: endsOn.trim() || null,
            is_active: active,
          });
          detailsSaved.current = true;
        }
        if (picked) {
          try {
            await api.upload<Offer>(`/api/admin/offers/${existingId}/image`, { files: file });
          } catch (err) {
            notifyCatalogChanged();
            setMessage(`Details saved, but the image upload failed (${errorMessage(err, "network problem")}). Tap Save to retry.`);
            setBusy(false);
            return;
          }
        }
      }
      notifyCatalogChanged();
      router.back();
    } catch (err) {
      setMessage(errorMessage(err, "Could not save. Check your connection and try again."));
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <TextField label="Title" value={title} onChangeText={(v) => (detailsSaved.current = false, setTitle(v))} error={errors.title} maxLength={80} />
      <Text style={styles.label}>Image</Text>
      <PhotoPicker
        photos={picked ? [{ key: "new", uri: picked.uri }] : initial ? [{ key: "old", uri: initial.image_url, removable: false }] : []}
        onPick={(p) => setPicked(p[0])}
        onRemove={() => setPicked(null)}
      />
      {errors.image ? (
        <Text accessibilityRole="alert" style={styles.err}>
          {errors.image}
        </Text>
      ) : null}
      <View style={{ height: spacing.lg }} />
      <TextField label="Link (optional)" value={link} onChangeText={(v) => (detailsSaved.current = false, setLink(v))} error={errors.link} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="/c/mobiles or https://..." />
      <Text style={styles.hint}>Dates are in India time (IST). Leave blank for no limit.</Text>
      <TextField label="Starts on (optional)" value={startsOn} onChangeText={(v) => (detailsSaved.current = false, setStartsOn(v))} error={errors.starts} placeholder="YYYY-MM-DD" autoCapitalize="none" />
      <TextField label="Ends on (optional)" value={endsOn} onChangeText={(v) => (detailsSaved.current = false, setEndsOn(v))} error={errors.ends} placeholder="YYYY-MM-DD" autoCapitalize="none" />
      <SwitchRow label="Active" value={active} onChange={(v) => (detailsSaved.current = false, setActive(v))} />
      {message ? (
        <Text accessibilityRole="alert" style={[styles.err, styles.msg]}>
          {message}
        </Text>
      ) : null}
      <View style={styles.save}>
        <Button title="Save" busy={busy} onPress={save} />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: font.sm, fontWeight: "600", color: colors.ink, marginBottom: spacing.xs },
  hint: { fontSize: font.sm, color: colors.muted, marginBottom: spacing.sm },
  err: { color: colors.danger, fontSize: font.sm, marginTop: spacing.xs },
  msg: { marginTop: spacing.md },
  save: { marginTop: spacing.lg, marginBottom: spacing.xl },
});
