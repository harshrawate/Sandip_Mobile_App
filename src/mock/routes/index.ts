import type { TokenTtl } from "../auth";
import type { Router } from "../router";
import { registerAdminRoutes } from "./admin";
import { registerAuthRoutes } from "./auth";
import { registerBookingRoutes } from "./bookings";
import { registerCustomerRoutes } from "./customers";
import { registerDashboardRoutes } from "./dashboard";
import { registerEmployeeRoutes } from "./employees";
import { registerInvoiceRoutes } from "./invoices";
import { registerOfferRoutes } from "./offers";
import { registerProductRoutes } from "./products";
import { registerPublicRoutes } from "./public";
import { registerShopProfileRoutes } from "./shopProfile";
import { registerStockRoutes } from "./stock";

/**
 * Every route module of the mock backend. Tasks 11-16 add theirs here: create `routes/<name>.ts` exporting
 * `registerXRoutes(r: Router)`, import it, and call it below.
 */
export function registerAllRoutes(r: Router, ttl: () => TokenTtl): void {
  registerPublicRoutes(r);
  registerAuthRoutes(r, ttl);
  registerAdminRoutes(r);
  registerDashboardRoutes(r);
  registerBookingRoutes(r);
  registerProductRoutes(r);
  registerOfferRoutes(r);
  registerCustomerRoutes(r);
  registerStockRoutes(r);
  registerInvoiceRoutes(r);
  registerEmployeeRoutes(r);
  registerShopProfileRoutes(r);
}
