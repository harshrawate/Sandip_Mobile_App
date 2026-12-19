import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { findById, notifyCatalogChanged, PRICE_HELP, SwitchRow, useVisitKey } from "../../../src/admin/catalogUi";
import { useApi } from "../../../src/api/ApiProvider";
import type { Category, Product, ProductImage } from "../../../src/api/types";
import { useAuth } from "../../../src/auth/AuthContext";
import { BackHeader } from "../../../src/components/BackHeader";
import { Button } from "../../../src/components/Button";
import { ErrorRetry } from "../../../src/components/ErrorRetry";
import { PageLoader } from "../../../src/components/Loader";
import { PhotoPicker, type PhotoItem, type PickedPhoto } from "../../../src/components/PhotoPicker";
import { ScreenContainer } from "../../../src/components/ScreenContainer";
import { TextField } from "../../../src/components/TextField";
import { useFetch } from "../../../src/hooks/useFetch";
import { errorMessage } from "../../../src/lib/errors";
import { isMoney } from "../../../src/lib/validators";
import { colors, font, radius, spacing } from "../../../src/theme";

interface Loaded {
  categories: Category[];
  product: Product | null;
}

export default function ProductScreen() {
  const api = useApi();
  const { id } = useLocalSearchParams<{ id: string }>();
  const existingId = id && id !== "new" && /^\d+$/.test(id) ? Number(id) : null;
  const visit = useVisitKey();
  const state = useFetch<Loaded>(async () => {
    const [categories, product] = await Promise.all([
      api.get<Category[]>("/api/categories"),
      existingId === null ? Promise.resolve(null) : findById<Product>(api, "/api/admin/products", existingId),
    ]);
    return { categories, product };
  }, [api, existingId, visit]);

  return (
    <>
      <BackHeader title={existingId === null ? "Add product" : "Edit product"} />
      {state.error ? (
        <ErrorRetry message={errorMessage(state.error, "Could not load the product.")} onRetry={state.reload} />
      ) : state.data === null ? (
        <PageLoader />
      ) : (
        <ProductForm key={`${existingId ?? "new"}-${visit}`} existingId={existingId} categories={state.data.categories} initial={state.data.product} />
      )}
    </>
  );
}

interface Pending extends PickedPhoto {
  key: string;
}

function ProductForm({ existingId, categories, initial }: { existingId: number | null; categories: Category[]; initial: Product | null }) {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [name, setName] = useState(initial?.name ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(initial?.category_id ?? categories[0]?.id ?? null);
  const [brand, setBrand] = useState(initial?.brand ?? "");
  const [price, setPrice] = useState(initial?.price ?? "");
  const [mrp, setMrp] = useState(initial?.mrp ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [available, setAvailable] = useState(initial?.is_available ?? true);
  const [featured, setFeatured] = useState(initial?.is_featured ?? false);
  const [hidden, setHidden] = useState(initial?.is_hidden ?? false);
  const [saved, setSaved] = useState<ProductImage[]>(initial?.images ?? []);
  const [pending, setPending] = useState<Pending[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Set after the first successful create: every later Save is a PATCH, so a retry never makes a second product.
  const savedId = useRef<number | null>(existingId);
  const counter = useRef(0);

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Enter the product name.";
    else if (name.length > 200) e.name = "Name can be at most 200 characters.";
    if (categoryId === null) e.category = "Choose a category.";
    if (brand.length > 120) e.brand = "Brand can be at most 120 characters.";
    if (!isMoney(price)) e.price = PRICE_HELP;
    if (mrp.trim()) {
      if (!isMoney(mrp)) e.mrp = PRICE_HELP;
      else if (!e.price && Number(mrp) < Number(price)) e.mrp = "MRP must not be lower than the price.";
    }
    return e;
  }

  async function save() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;
    setBusy(true);
    const body = {
      category_id: categoryId,
      name: name.trim(),
      brand: brand.trim(),
      price: price.trim(),
      mrp: mrp.trim() || null,
      description,
      is_available: available,
      is_featured: featured,
      is_hidden: hidden,
    };
    try {
      let product: Product;
      if (savedId.current === null) {
        product = await api.post<Product>("/api/admin/products", { ...body, specs: {} });
        savedId.current = product.id;
      } else {
        product = await api.patch<Product>(`/api/admin/products/${savedId.current}`, body);
      }
      let left = pending;
      try {
        for (const photo of pending) {
          const res = await api.upload<Product>(`/api/admin/products/${product.id}/images`, {
            files: [{ name: "file", uri: photo.uri, mime: photo.mime, filename: photo.filename }],
          });
          left = left.filter((x) => x.key !== photo.key);
          setPending(left);
          setSaved(res.images);
        }
      } catch (err) {
        notifyCatalogChanged();
        setMessage(`Product saved, but a photo upload failed (${errorMessage(err, "network problem")}). Tap Save to retry.`);
        setBusy(false);
        return;
      }
      notifyCatalogChanged();
      router.back();
    } catch (err) {
      setMessage(errorMessage(err, "Could not save. Check your connection and try again."));
      setBusy(false);
    }
  }

  async function removeSaved(key: string) {
    const imageId = Number(key.slice(1));
    try {
      await api.del(`/api/admin/products/${savedId.current}/images/${imageId}`);
      setSaved((cur) => cur.filter((i) => i.id !== imageId));
      notifyCatalogChanged();
    } catch (err) {
      setMessage(errorMessage(err, "Could not remove the photo."));
    }
  }

  const photos: PhotoItem[] = [
    ...saved.map((i) => ({ key: `s${i.id}`, uri: i.url, removable: isAdmin })),
    ...pending.map((p) => ({ key: p.key, uri: p.uri })),
  ];

  return (
    <ScreenContainer>
      <TextField label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={200} />
      <Text style={styles.label}>Category</Text>
      <View style={styles.chips}>
        {categories.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={`Category: ${c.name}`}
            accessibilityState={{ selected: categoryId === c.id }}
            onPress={() => setCategoryId(c.id)}
            style={[styles.chip, categoryId === c.id && styles.chipOn]}
          >
            <Text style={[styles.chipText, categoryId === c.id && styles.chipTextOn]}>{c.name}</Text>
          </Pressable>
        ))}
      </View>
      {errors.category ? <Text style={styles.err}>{errors.category}</Text> : null}
      <TextField label="Brand" value={brand} onChangeText={setBrand} error={errors.brand} maxLength={120} />
      <TextField label="Price" value={price} onChangeText={setPrice} error={errors.price} keyboardType="decimal-pad" placeholder="e.g. 1499.50" />
      <TextField label="MRP" value={mrp} onChangeText={setMrp} error={errors.mrp} keyboardType="decimal-pad" placeholder="Original price (optional)" />
      <TextField label="Description" value={description} onChangeText={setDescription} multiline style={styles.multiline} textAlignVertical="top" />
      <SwitchRow label="Available" value={available} onChange={setAvailable} />
      <SwitchRow label="Featured" value={featured} onChange={setFeatured} />
      <SwitchRow label="Hidden from the shop" value={hidden} onChange={setHidden} />
      <Text style={styles.label}>Photos</Text>
      <PhotoPicker
        multiple
        photos={photos}
        onPick={(picked) => setPending((cur) => [...cur, ...picked.map((p) => ({ ...p, key: `p${++counter.current}` }))])}
        onRemove={(key) => (key.startsWith("s") ? removeSaved(key) : setPending((cur) => cur.filter((p) => p.key !== key)))}
      />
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.lg },
  chip: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, justifyContent: "center" },
  chipOn: { backgroundColor: colors.green700, borderColor: colors.green700 },
  chipText: { fontSize: font.sm, fontWeight: "600", color: colors.ink },
  chipTextOn: { color: colors.white },
  multiline: { minHeight: 96, paddingTop: spacing.md },
  err: { color: colors.danger, fontSize: font.sm },
  msg: { marginTop: spacing.md },
  save: { marginTop: spacing.lg, marginBottom: spacing.xl },
});
