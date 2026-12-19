import { Redirect } from "expo-router";

// The More tab opens the MoreSheet (see _layout); a deep link or reload to this route goes to the dashboard.
export default function More() {
  return <Redirect href="/admin" />;
}
