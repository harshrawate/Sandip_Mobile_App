import { AdminPlaceholder } from "../../src/admin/Placeholder";
import { RequireRole } from "../../src/auth/RequireRole";

export default function Employees() {
  return (
    <RequireRole role="admin">
      <AdminPlaceholder title="Employees" />
    </RequireRole>
  );
}
