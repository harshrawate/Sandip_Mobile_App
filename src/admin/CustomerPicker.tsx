import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useApi } from "../api/ApiProvider";
import type { Customer } from "../api/types";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InlineLoader } from "../components/Loader";
import { TextField } from "../components/TextField";
import { errorMessage } from "../lib/errors";
import { normalizePhone } from "../lib/format";
import { colors, font, radius, spacing } from "../theme";
import { notifyCatalogChanged } from "./catalogUi";

export const CUSTOMER_DEBOUNCE_MS = 250;

/** Pick a customer by searching name or phone, or create one on the spot (name + phone). */
export function CustomerPicker({ value, onChange }: { value: Customer | null; onChange: (c: Customer | null) => void }) {
  const api = useApi();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    const term = q.trim();
    setFailed(false);
    if (!term) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false; // a newer search (or unmount) supersedes this one
    setLoading(true);
    const t = setTimeout(() => {
      api.get<Customer[]>("/api/admin/customers", { q: term, limit: 8 }).then(
        (list) => {
          if (cancelled) return;
          setResults(Array.isArray(list) ? list.slice(0, 8) : []);
          setLoading(false);
        },
        () => {
          if (cancelled) return;
          setResults([]);
          setFailed(true);
          setLoading(false);
        },
      );
    }, CUSTOMER_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, api]);

  async function create() {
    if (savingRef.current) return;
    const p = normalizePhone(phone);
    if (!name.trim()) return setErr("Name is required.");
    if (name.trim().length > 100) return setErr("Name can be at most 100 characters.");
    if (!p) return setErr("Enter a valid 10-digit mobile number.");
    setErr("");
    savingRef.current = true;
    setSaving(true);
    try {
      const c = await api.post<Customer>("/api/admin/customers", { name: name.trim(), phone: p });
      notifyCatalogChanged();
      setAdding(false);
      setName("");
      setPhone("");
      onChange(c);
    } catch (e) {
      setErr(errorMessage(e, "Could not create the customer."));
    }
    savingRef.current = false;
    setSaving(false);
  }

  if (value) {
    return (
      <Card style={styles.chosen}>
        <View style={styles.flex}>
          <Text style={styles.name}>{value.name}</Text>
          <Text style={styles.sub}>{value.phone}</Text>
        </View>
        <Button title="Change" variant="secondary" compact height={44} accessibilityLabel="Change customer" onPress={() => onChange(null)} />
      </Card>
    );
  }
  return (
    <View>
      <TextField label="Search customers" value={q} onChangeText={setQ} placeholder="Name or phone" returnKeyType="search" autoCorrect={false} />
      {loading ? <InlineLoader label="Searching customers" /> : null}
      {failed ? (
        <Text accessibilityRole="alert" style={styles.err}>
          Could not search customers.
        </Text>
      ) : null}
      {!loading && !failed && q.trim() && results.length === 0 ? <Text style={styles.sub}>No customers found.</Text> : null}
      {results.length > 0 ? (
        <View style={styles.list}>
          {results.map((c) => (
            <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Choose ${c.name}`} style={styles.hit} onPress={() => onChange(c)}>
              <Text style={styles.name}>{c.name}</Text>
              <Text style={styles.sub}>{c.phone}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!adding ? (
        <Button title="Add new customer" variant="secondary" onPress={() => setAdding(true)} />
      ) : (
        <Card style={styles.add}>
          <TextField label="New customer name" value={name} onChangeText={setName} maxLength={100} />
          <TextField label="New customer phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="10-digit mobile number" />
          {err ? (
            <Text accessibilityRole="alert" style={styles.err}>
              {err}
            </Text>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button title="Cancel" variant="secondary" disabled={saving} onPress={() => setAdding(false)} />
            </View>
            <View style={styles.flex}>
              <Button title="Save customer" busy={saving} onPress={create} />
            </View>
          </View>
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chosen: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: font.md, fontWeight: "600", color: colors.ink },
  sub: { fontSize: font.sm, color: colors.muted, marginBottom: spacing.sm },
  err: { color: colors.danger, fontSize: font.sm, marginBottom: spacing.sm },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginBottom: spacing.lg, overflow: "hidden" },
  hit: { minHeight: 48, justifyContent: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  add: { gap: spacing.xs },
  row: { flexDirection: "row", gap: spacing.sm },
});
