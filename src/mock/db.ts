import type { Booking, Category, Customer, Invoice, Offer, Product, ShopProfile, StockEntry, User } from "../api/types";

/** Stored user; `password` is plain text because this is fake demo data. */
export interface DbUser extends User {
  password: string;
  /** Bumped on password reset and deactivation; tokens issued at an older version stop working (like the backend). */
  token_version: number;
}

/** In-memory tables. Later tasks add their own tables (customers, stock, invoices...) here. */
export interface Db {
  users: DbUser[];
  categories: Category[];
  products: Product[];
  offers: Offer[];
  profile: ShopProfile;
  bookings: Booking[];
  customers: Customer[];
  stock: StockEntry[];
  invoices: Invoice[];
  /** Shop GSTIN (a server setting on the real backend); "" means invoices are titled INVOICE, not TAX INVOICE. */
  shopGstin: string;
  /** Last id handed out per table. */
  seq: Record<string, number>;
}

export function emptyDb(): Db {
  return {
    users: [],
    categories: [],
    products: [],
    offers: [],
    profile: {
      shop_name: "", tagline: "", phone: "", whatsapp: "", address: "", hours: "", map_url: "",
      about_text: "", owner_name: "", owner_role: "Owner", owner_message: "", owner_photo_url: null,
    },
    bookings: [],
    customers: [],
    stock: [],
    invoices: [],
    shopGstin: "",
    seq: {},
  };
}

/** Next auto-increment id for a table. */
export function nextId(db: Db, table: string): number {
  db.seq[table] = (db.seq[table] ?? 0) + 1;
  return db.seq[table];
}
