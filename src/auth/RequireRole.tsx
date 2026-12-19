import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { useAuth, type Role } from "./AuthContext";

/** Renders children only for the given role(s); anyone else is sent to the admin dashboard. */
export function RequireRole({ role, children }: { role: Role | Role[]; children: ReactNode }) {
  const { user } = useAuth();
  const allowed = Array.isArray(role) ? role : [role];
  if (!user || !allowed.includes(user.role)) return <Redirect href="/admin" />;
  return <>{children}</>;
}
