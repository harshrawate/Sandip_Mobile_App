// Response shapes mirror the backend (Pydantic) exactly. Money (Decimal) is a string; dates are ISO strings.

export type Role = "admin" | "employee" | "user";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  is_active: boolean;
}

/** Body of POST /api/auth/login and /api/auth/refresh. */
export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  user: User;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  sort_order: number;
}

export interface ProductImage {
  id: number;
  /** Relative (`/uploads/...`); resolve with `resolveMediaUrl`. */
  url: string;
  sort_order: number;
}

export interface Product {
  id: number;
  category_id: number;
  name: string;
  slug: string;
  brand: string;
  price: string;
  /** Original price; null when there is no discount. */
  mrp: string | null;
  description: string;
  specs: Record<string, unknown>;
  is_available: boolean;
  is_featured: boolean;
  is_hidden: boolean;
  created_at: string;
  images: ProductImage[];
}

/** Public offers carry these fields only. */
export interface OfferPublic {
  id: number;
  title: string;
  image_url: string;
  link_url: string | null;
}

export interface Offer extends OfferPublic {
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface ShopProfile {
  shop_name: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  address: string;
  hours: string;
  map_url: string;
  about_text: string;
  owner_name: string;
  owner_role: string;
  owner_message: string;
  owner_photo_url: string | null;
}

export type BookingStatus = "new" | "contacted" | "visited" | "closed";

/** Response of the public POST /api/bookings. */
export interface BookingPublic {
  id: number;
  status: BookingStatus;
  created_at: string;
}

export interface Booking extends BookingPublic {
  product_id: number | null;
  name: string;
  phone: string;
  note: string;
  handled_by: number | null;
  product_name: string | null;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string;
  dues: string;
  note: string;
  created_at: string;
}

export interface StockEntry {
  id: number;
  entry_date: string;
  item_name: string;
  product_id: number | null;
  quantity: number;
  unit_cost: string;
  supplier: string;
  note: string;
  created_by: number | null;
  created_at: string;
}

/** GET /api/admin/stock/report. Only `entries` is paged; totals cover the whole period. */
export interface StockReport {
  from: string;
  to: string;
  total_items: number;
  total_value: string;
  entries: StockEntry[];
}

export interface InvoiceItem {
  id: number;
  description: string;
  quantity: number;
  unit_price: string;
  tax_rate: string;
  line_subtotal: string;
  line_tax: string;
  position: number;
}

export type InvoiceStatus = "active" | "cancelled";

export interface InvoiceSummary {
  id: number;
  number: string;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  date: string;
  subtotal: string;
  discount: string;
  tax_total: string;
  total: string;
  amount_paid: string;
  add_remainder_to_dues: boolean;
  dues_added: string;
  status: InvoiceStatus;
  created_by: number | null;
  created_at: string;
  cancelled_at: string | null;
}

export interface Invoice extends InvoiceSummary {
  customer_address: string;
  items: InvoiceItem[];
}

export interface LatestBooking {
  id: number;
  name: string;
  phone: string;
  product_name: string | null;
  status: BookingStatus;
  created_at: string;
}

export interface DashboardStats {
  new_bookings_today: number;
  bookings_waiting: number;
  total_dues: string;
  stock_in_this_month: string;
  invoices_this_month: string;
  latest_bookings: LatestBooking[];
}

/** A page of a list endpoint; `total` is the whole filtered count (X-Total-Count). */
export interface Paged<T> {
  items: T[];
  total: number;
}
