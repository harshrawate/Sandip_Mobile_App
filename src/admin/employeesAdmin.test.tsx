import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import Employees from "../../app/admin/employees";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => require("react").createElement(require("react-native").Text, null, `redirect:${href}`),
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
jest.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: (globalThis as { __user?: unknown }).__user }) }));

async function setup(creds = DEMO_ADMIN) {
  __resetTokensForTests();
  const api = new MockClient({ latencyMs: 0 });
  const t = await api.post<AuthTokens>("/api/auth/login", creds);
  await saveTokens(t);
  (globalThis as { __user?: unknown }).__user = t.user;
  await render(
    <ApiProvider client={api}>
      <Employees />
    </ApiProvider>,
  );
  return api;
}
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

describe("employees admin", () => {
  it("an employee is redirected to the dashboard and nothing is requested", async () => {
    await setup(DEMO_STAFF);
    expect(await screen.findByText("redirect:/admin")).toBeTruthy();
    expect(screen.queryByText("Employees")).toBeNull();
  });

  it("lists staff with role and status", async () => {
    await setup();
    expect(await screen.findByText("Demo Staff")).toBeTruthy();
    expect(screen.getByText("Demo Admin")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
    expect(screen.getByText("You")).toBeTruthy();
    expect(screen.getAllByText("Active")).toHaveLength(2);
  });

  it("creates an employee: validates, then adds the row and a clean form on the next open", async () => {
    const api = await setup();
    await fireEvent.press(await screen.findByText("Add employee"));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Nina New");
    await fireEvent.changeText(screen.getByLabelText("Email"), "nina@shop.test");
    await fireEvent.changeText(screen.getByLabelText("Password"), "short");
    await fireEvent.press(screen.getByText("Save employee"));
    expect(await screen.findByText("Password must be at least 8 characters.")).toBeTruthy();
    expect(api.db.users).toHaveLength(2);
    await fireEvent.changeText(screen.getByLabelText("Password"), "longenough");
    await fireEvent.press(screen.getByText("Save employee"));
    expect(await screen.findByText("Nina New was added.")).toBeTruthy();
    expect(api.db.users.find((u) => u.email === "nina@shop.test")).toMatchObject({ role: "employee", is_active: true });
    await screen.findByText("nina@shop.test");
    await fireEvent.press(screen.getByText("Add employee"));
    expect(screen.getByLabelText("Name").props.value).toBe("");
    expect(screen.getByLabelText("Password").props.value).toBe("");
  });

  it("shows the server's message for a duplicate email", async () => {
    await setup();
    await fireEvent.press(await screen.findByText("Add employee"));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Dup");
    await fireEvent.changeText(screen.getByLabelText("Email"), DEMO_STAFF.email.toUpperCase());
    await fireEvent.changeText(screen.getByLabelText("Password"), "longenough");
    await fireEvent.press(screen.getByText("Save employee"));
    expect(await screen.findByText("Email already in use")).toBeTruthy();
  });

  it("edits name and email", async () => {
    const api = await setup();
    await fireEvent.press(await screen.findByLabelText("Edit Demo Staff"));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Staff Renamed");
    await fireEvent.changeText(screen.getByLabelText("Email"), "renamed@shop.test");
    await fireEvent.press(screen.getByText("Save changes"));
    expect(await screen.findByText("Staff Renamed was updated.")).toBeTruthy();
    expect(api.db.users[1]).toMatchObject({ name: "Staff Renamed", email: "renamed@shop.test" });
  });

  it("resets a password and signs the employee out", async () => {
    const api = await setup();
    const old = await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF);
    await fireEvent.press(await screen.findByLabelText("Reset password for Demo Staff"));
    await fireEvent.changeText(screen.getByLabelText("New password"), "tiny");
    await fireEvent.press(screen.getByText("Save new password"));
    expect(await screen.findByText("Password must be at least 8 characters.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("New password"), "brandnewpass");
    await fireEvent.press(screen.getByText("Save new password"));
    expect(await screen.findByText(/Password for Demo Staff was reset/)).toBeTruthy();
    expect(api.db.users[1]).toMatchObject({ password: "brandnewpass", token_version: 1 });
    await expect(api.post("/api/auth/refresh", { refresh_token: old.refresh_token })).rejects.toMatchObject({ status: 401 });
  });

  it("deactivates after a confirm, then activates again", async () => {
    const api = await setup();
    await press("Deactivate Demo Staff");
    await screen.findByText(/Deactivate Demo Staff\?/);
    await fireEvent.press(screen.getByText("Cancel"));
    expect(api.db.users[1].is_active).toBe(true);
    await press("Deactivate Demo Staff");
    await fireEvent.press(await screen.findByText("Yes, deactivate"));
    expect(await screen.findByText("Demo Staff was deactivated and signed out.")).toBeTruthy();
    expect(api.db.users[1].is_active).toBe(false);
    expect(screen.getByText("Inactive")).toBeTruthy();
    await press("Activate Demo Staff");
    expect(await screen.findByText("Demo Staff is active again.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Inactive")).toBeNull());
  });

  it("refuses to deactivate your own account with the server's message", async () => {
    const api = await setup();
    await press("Deactivate Demo Admin");
    await fireEvent.press(await screen.findByText("Yes, deactivate"));
    expect(await screen.findByText("You cannot deactivate your own account")).toBeTruthy();
    expect(api.db.users[0].is_active).toBe(true);
  });
});
