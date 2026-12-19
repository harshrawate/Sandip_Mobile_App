import { AdminPlaceholder } from "../../src/admin/Placeholder";
import { RequireRole } from "../../src/auth/RequireRole";

export default function ShopProfile() {
  return (
    <RequireRole role="admin">
      <AdminPlaceholder title="Shop profile" />
    </RequireRole>
  );
}
