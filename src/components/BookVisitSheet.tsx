import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useApi } from "../api/ApiProvider";
import type { Product } from "../api/types";
import { errorMessage } from "../lib/errors";
import { normalizePhone } from "../lib/format";
import { useShopProfile } from "../shop/ShopProfileContext";
import { colors, font, spacing } from "../theme";
import { BottomSheet } from "./BottomSheet";
import { Button } from "./Button";
import { TextField } from "./TextField";

export const NAME_MAX = 80;

interface Props {
  /** Omit for a general visit request (e.g. from Contact). */
  product?: Pick<Product, "id" | "name"> | null;
  visible: boolean;
  onClose: () => void;
}

export function BookVisitSheet({ product, visible, onClose }: Props) {
  const api = useApi();
  const { profile } = useShopProfile();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [phoneErr, setPhoneErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Fresh form each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setName("");
    setPhone("");
    setNameErr(null);
    setPhoneErr(null);
    setFormErr(null);
    setBusy(false);
    setDone(false);
    inFlight.current = false;
  }, [visible]);

  const submit = async () => {
    if (inFlight.current) return;
    const trimmed = name.trim();
    const ten = normalizePhone(phone);
    setNameErr(trimmed ? null : "Enter your name");
    setPhoneErr(ten ? null : "Enter a valid 10-digit mobile number");
    setFormErr(null);
    if (!trimmed || !ten) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await api.post("/api/bookings", product ? { name: trimmed, phone: ten, product_id: product.id } : { name: trimmed, phone: ten });
      if (alive.current) setDone(true);
    } catch (e) {
      if (alive.current) setFormErr(errorMessage(e, "Could not send your request. Check your connection and try again."));
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const open = (url: string) => Linking.openURL(url).catch(() => undefined);

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {done ? (
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            Thanks, we will see you at the shop
          </Text>
          <Text style={styles.sub}>{product ? `We have noted your interest in ${product.name}.` : "We have noted your request."}</Text>
          <View style={styles.stack}>
            {profile.hasPhone ? <Button title="Call" variant="secondary" onPress={() => open(`tel:${profile.phone}`)} /> : null}
            {profile.hasWhatsapp ? (
              <Button title="WhatsApp" variant="secondary" onPress={() => open(`https://wa.me/${profile.whatsapp}`)} />
            ) : null}
            <Button title="Close" onPress={onClose} />
          </View>
        </View>
      ) : (
        <View>
          <Text accessibilityRole="header" style={styles.title}>
            Book shop visit
          </Text>
          <Text style={styles.sub}>{product ? product.name : "We will note your visit"}</Text>
          <TextField
            label="Your name"
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX}
            autoComplete="name"
            textContentType="name"
            error={nameErr}
            editable={!busy}
          />
          <TextField
            label="Mobile number"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            error={phoneErr}
            editable={!busy}
          />
          {formErr ? (
            <Text accessibilityRole="alert" style={styles.formErr}>
              {formErr}
            </Text>
          ) : null}
          <Button title="Confirm visit" onPress={submit} busy={busy} />
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: font.xl, fontWeight: "700", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.lg },
  stack: { gap: spacing.sm },
  formErr: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.md },
});
