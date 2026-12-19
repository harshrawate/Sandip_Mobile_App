import type { Product } from "../api/types";
import { emptyDb, type Db } from "./db";
import { demoUrl } from "./images";

// Mirrors backend/scripts/seed_demo.py (names, brands, prices, specs).
const CATEGORIES: [string, string, number][] = [
  ["Mobiles", "mobiles", 1],
  ["Accessories", "accessories", 2],
  ["Home Appliances", "home-appliances", 3],
];

type Spec = {
  cat: string; name: string; brand: string; price: string; mrp: string; description: string;
  specs: Record<string, string>; is_available?: boolean; is_featured?: boolean; is_hidden?: boolean;
};

const mobile = (
  name: string, brand: string, price: string, mrp: string, ram: string, storage: string,
  battery: string, camera: string, description: string, extra: Partial<Spec> = {},
): Spec => ({
  cat: "mobiles", name, brand, price, mrp, description,
  specs: { RAM: ram, Storage: storage, Battery: battery, Camera: camera }, ...extra,
});

const PRODUCTS: Spec[] = [
  mobile("Samsung Galaxy M35 5G", "Samsung", "18999", "24999", "8 GB", "128 GB", "6000 mAh", "50 MP triple",
    "Big AMOLED display and a battery that lasts two days.", { is_featured: true }),
  mobile("Redmi Note 13 Pro", "Redmi", "23999", "28999", "8 GB", "256 GB", "5100 mAh", "200 MP main",
    "Sharp 200 MP camera with fast 67W charging."),
  mobile("Realme Narzo 70 Pro", "Realme", "16999", "19999", "8 GB", "128 GB", "5000 mAh", "50 MP Sony",
    "Smooth 120 Hz AMOLED screen at a friendly price."),
  mobile("Vivo T3 5G", "Vivo", "17499", "21999", "8 GB", "128 GB", "5000 mAh", "50 MP dual",
    "Slim, light phone with a bright display.", { is_available: false }),
  mobile("Apple iPhone 15", "Apple", "69900", "79900", "6 GB", "128 GB", "3349 mAh", "48 MP dual",
    "A16 Bionic chip with a great camera and USB-C.", { is_featured: true }),
  { cat: "accessories", name: "boAt Airdopes 141 Earbuds", brand: "boAt", price: "1299", mrp: "4490",
    description: "True wireless earbuds with 42 hours of playback.",
    specs: { Battery: "42 hours", Connectivity: "Bluetooth 5.3", "Water resistance": "IPX4" } },
  { cat: "accessories", name: "Mi 20W Fast Charger", brand: "Xiaomi", price: "699", mrp: "999",
    description: "Compact 20W USB-C wall charger for quick top-ups.",
    specs: { Output: "20W", Port: "USB-C", Safety: "Over-current protection" } },
  // Hidden on purpose: public routes must never expose it (staff routes in later tasks do).
  { cat: "accessories", name: "Shockproof Back Cover", brand: "Spigen", price: "349", mrp: "599",
    description: "Clear shockproof cover with raised edges to protect the camera.",
    specs: { Material: "TPU", Fit: "Universal 6.5 inch" }, is_hidden: true },
  { cat: "accessories", name: "Ambrane 10000 mAh Power Bank", brand: "Ambrane", price: "999", mrp: "1799",
    description: "Slim power bank with dual output and fast charging.",
    specs: { Capacity: "10000 mAh", Ports: "USB-A + USB-C", Output: "22.5W" } },
  { cat: "home-appliances", name: "LG 242 L Double Door Refrigerator", brand: "LG", price: "27990", mrp: "34990",
    description: "Frost-free double door fridge with smart inverter compressor.",
    specs: { Capacity: "242 L", Rating: "3 star", Warranty: "1 year + 10 years compressor" } },
  { cat: "home-appliances", name: "Samsung 7 kg Front Load Washing Machine", brand: "Samsung", price: "29490",
    mrp: "38990", description: "Front load washer with hygiene steam and quiet digital inverter motor.",
    specs: { Capacity: "7 kg", "Spin speed": "1200 rpm", Rating: "5 star" } },
  { cat: "home-appliances", name: "Mi 43 inch 4K LED Smart TV", brand: "Xiaomi", price: "26999", mrp: "39999",
    description: "4K Ultra HD smart TV with Dolby Vision and built-in streaming apps.",
    specs: { Screen: "43 inch", Resolution: "3840 x 2160", "Refresh rate": "60 Hz" }, is_featured: false },
];

const OFFERS: [string, string | null, string][] = [
  ["Festive sale: up to 30% off mobiles", "/c/mobiles", "offer-1.png"],
  ["Free cover with every phone", "/c/accessories", "offer-2.png"],
  ["Home appliance exchange offer", null, "offer-3.png"],
];

export const DEMO_ADMIN = { email: "admin@demo.local", password: "admin12345" };
export const DEMO_STAFF = { email: "staff@demo.local", password: "staff12345" };

export const slugify = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const BASE_TIME = Date.UTC(2026, 0, 1, 9, 0, 0);

/** A fresh database with the demo content. */
export function createSeededDb(): Db {
  const db = emptyDb();
  const createdAt = new Date(BASE_TIME).toISOString();

  db.users.push(
    { id: 1, name: "Demo Admin", email: DEMO_ADMIN.email, password: DEMO_ADMIN.password, role: "admin", is_active: true },
    { id: 2, name: "Demo Staff", email: DEMO_STAFF.email, password: DEMO_STAFF.password, role: "employee", is_active: true },
  );
  db.seq.users = 2;

  const catIds = new Map<string, number>();
  CATEGORIES.forEach(([name, slug, sort_order], i) => {
    db.categories.push({ id: i + 1, name, slug, sort_order });
    catIds.set(slug, i + 1);
  });
  db.seq.categories = CATEGORIES.length;

  PRODUCTS.forEach((s, i) => {
    const slug = slugify(s.name);
    const product: Product = {
      id: i + 1,
      category_id: catIds.get(s.cat) as number,
      name: s.name,
      slug,
      brand: s.brand,
      price: s.price,
      mrp: s.mrp,
      description: s.description,
      specs: s.specs,
      is_available: s.is_available ?? true,
      is_featured: s.is_featured ?? false,
      is_hidden: s.is_hidden ?? false,
      created_at: new Date(BASE_TIME + i * 3_600_000).toISOString(),
      images: [{ id: i + 1, url: demoUrl(`${slug}.png`), sort_order: 0 }],
    };
    db.products.push(product);
  });
  db.seq.products = PRODUCTS.length;
  db.seq.product_images = PRODUCTS.length;

  OFFERS.forEach(([title, link_url, file], i) => {
    db.offers.push({
      id: i + 1, title, link_url, image_url: demoUrl(file), starts_on: null, ends_on: null,
      is_active: true, sort_order: i, created_at: createdAt,
    });
  });
  db.seq.offers = OFFERS.length;

  // Clearly fake details so nobody mistakes the demo for a real shop.
  db.profile = {
    shop_name: "Demo Mobile & Appliances (placeholder)",
    tagline: "Phones, accessories and home appliances",
    phone: "9999900000",
    whatsapp: "9999900000",
    address: "123 Placeholder Road, Sample Town, 000000",
    hours: "Mon-Sat 10:00 AM - 8:00 PM",
    map_url: "",
    about_text: "This is placeholder text for the demo shop. Replace it from Admin > Shop profile.",
    owner_name: "Demo Owner (placeholder)",
    owner_role: "Owner",
    owner_message: "This is placeholder text. Replace it from Admin > Shop profile.",
    owner_photo_url: demoUrl("owner.png"),
  };
  return db;
}
