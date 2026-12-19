import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { resolveMediaUrl } from "../api/client";
import { colors, font, radius, spacing } from "../theme";
import { Button } from "./Button";

export interface PhotoItem {
  key: string;
  /** Server path (`/uploads/..`) or a local file URI. */
  uri: string;
  /** False hides the remove button (e.g. saved photos for staff who may not delete). */
  removable?: boolean;
}

export interface PickedPhoto {
  uri: string;
  mime: string;
  filename?: string;
}

interface Props {
  photos: PhotoItem[];
  onPick: (picked: PickedPhoto[]) => void;
  onRemove: (key: string) => void;
  /** Allow several photos per pick (products); a single replaced photo otherwise (offers). */
  multiple?: boolean;
}

const EXT_MIME: Record<string, string> = { png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", jpg: "image/jpeg", jpeg: "image/jpeg" };

function toPicked(a: ImagePicker.ImagePickerAsset): PickedPhoto {
  const ext = (a.fileName ?? a.uri).split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  return { uri: a.uri, mime: a.mimeType?.startsWith("image/") ? a.mimeType : (EXT_MIME[ext] ?? "image/jpeg"), filename: a.fileName ?? undefined };
}

/** Take a photo or choose from the gallery, with a thumbnail and a remove button for each photo. */
export function PhotoPicker({ photos, onPick, onRemove, multiple = false }: Props) {
  const [message, setMessage] = useState("");

  async function run(source: "camera" | "gallery") {
    setMessage("");
    try {
      if (source === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setMessage("Camera permission is needed to take a photo. You can allow it in Settings.");
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.8, allowsMultipleSelection: multiple && source === "gallery" };
      const res = source === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (!res.canceled && res.assets.length) onPick(res.assets.map(toPicked));
    } catch {
      setMessage("Could not open the photo picker.");
    }
  }

  return (
    <View style={styles.wrap}>
      {photos.length ? (
        <View style={styles.grid}>
          {photos.map((p, i) => (
            <View key={p.key} style={styles.thumbWrap}>
              <Image source={{ uri: resolveMediaUrl(p.uri) ?? undefined }} contentFit="cover" style={styles.thumb} accessibilityLabel={`Photo ${i + 1} preview`} />
              {p.removable === false ? null : (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => onRemove(p.key)} hitSlop={6} style={styles.remove}>
                  <Text style={styles.removeText}>{"×"}</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.none}>No photo yet</Text>
      )}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button title="Take photo" variant="secondary" compact numberOfLines={1} onPress={() => run("camera")} />
        </View>
        <View style={styles.flex}>
          <Button title="Choose from gallery" variant="secondary" compact numberOfLines={1} onPress={() => run("gallery")} />
        </View>
      </View>
      {message ? (
        <Text accessibilityRole="alert" style={styles.msg}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  thumbWrap: { width: 96, height: 96 },
  thumb: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.surface },
  remove: { position: "absolute", top: -8, right: -8, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center" },
  removeText: { color: colors.white, fontSize: 20, lineHeight: 22, fontWeight: "700" },
  none: { fontSize: font.sm, color: colors.muted },
  buttons: { flexDirection: "row", gap: spacing.sm },
  flex: { flex: 1 },
  msg: { fontSize: font.sm, color: colors.danger },
});
