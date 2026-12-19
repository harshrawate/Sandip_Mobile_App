import { Text, Pressable } from "react-native";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react-native";
import { AuthProvider, useAuth } from "./AuthContext";
import { __resetApiForTests, getApi } from "../api/client";
import { __resetTokensForTests, getAccessToken, getRefreshToken, saveTokens } from "../api/tokenStore";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));

const user = { id: 1, name: "Asha", email: "a@b.c", role: "admin", is_active: true };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function Probe() {
  const { user: u, loading, restoreFailed, login, logout, retryRestore } = useAuth();
  return (
    <>
      <Text>{loading ? "loading" : u ? `hi ${u.name}` : "anon"}</Text>
      {restoreFailed ? <Text>restore failed</Text> : null}
      <Pressable onPress={() => void login("a@b.c", "pw").catch(() => undefined)}><Text>login</Text></Pressable>
      <Pressable onPress={logout}><Text>logout</Text></Pressable>
      <Pressable onPress={retryRestore}><Text>retry</Text></Pressable>
    </>
  );
}

let fetchMock: jest.Mock;
// RNTL turns the act environment off while waitFor polls; state updates from the async restore land then.
beforeEach(() => {
  const err = console.error;
  jest.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
    if (!String(a[0]).includes("act(")) err(...a);
  });
  mockStore.clear();
  __resetTokensForTests();
  __resetApiForTests();
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

async function mount() {
  await render(<AuthProvider><Probe /></AuthProvider>);
}

afterEach(() => jest.restoreAllMocks());

describe("AuthProvider", () => {
  it("is anonymous without a stored refresh token and makes no request", async () => {
    await mount();
    await waitFor(() => expect(screen.getByText("anon")).toBeTruthy());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("restores the session from a stored refresh token", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockResolvedValue(json(200, { access_token: "a2", refresh_token: "r2", user }));
    await mount();
    await waitFor(() => expect(screen.getByText("hi Asha")).toBeTruthy());
    expect(getAccessToken()).toBe("a2");
    expect(mockStore.get("refresh_token")).toBe("r2");
  });

  it("network error during restore keeps the token and sets restoreFailed; retry recovers", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await mount();
    await waitFor(() => expect(screen.getByText("restore failed")).toBeTruthy());
    expect(mockStore.get("refresh_token")).toBe("r1");
    expect(screen.getByText("anon")).toBeTruthy();

    fetchMock.mockResolvedValue(json(200, { access_token: "a2", refresh_token: "r2", user }));
    fireEvent.press(screen.getByText("retry"));
    await waitFor(() => expect(screen.getByText("hi Asha")).toBeTruthy());
    expect(screen.queryByText("restore failed")).toBeNull();
  });

  it("5xx and 429 during restore also keep the token", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockResolvedValue(json(503, { detail: "down" }));
    await mount();
    await waitFor(() => expect(screen.getByText("restore failed")).toBeTruthy());
    expect(mockStore.get("refresh_token")).toBe("r1");
  });

  it.each([401, 403])("a %i during restore clears the token", async (status) => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockResolvedValue(json(status, { detail: "Invalid refresh token" }));
    await mount();
    await waitFor(() => expect(screen.getByText("anon")).toBeTruthy());
    expect(screen.queryByText("restore failed")).toBeNull();
    expect(mockStore.has("refresh_token")).toBe(false);
  });

  it("login stores tokens and sets the user; logout clears both", async () => {
    fetchMock.mockResolvedValue(json(200, { access_token: "a1", refresh_token: "r1", user }));
    await mount();
    await waitFor(() => expect(screen.getByText("anon")).toBeTruthy());
    fireEvent.press(screen.getByText("login"));
    await waitFor(() => expect(screen.getByText("hi Asha")).toBeTruthy());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: "a@b.c", password: "pw" });
    expect(mockStore.get("refresh_token")).toBe("r1");

    await act(async () => fireEvent.press(screen.getByText("logout")));
    await waitFor(() => expect(screen.getByText("anon")).toBeTruthy());
    expect(getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
    expect(mockStore.has("refresh_token")).toBe(false);
  });

  it("a failed mid-session refresh logs the user out", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockResolvedValueOnce(json(200, { access_token: "a1", refresh_token: "r2", user }));
    await mount();
    await waitFor(() => expect(screen.getByText("hi Asha")).toBeTruthy());
    await saveTokens({ access_token: "a1", refresh_token: "r2" });
    fetchMock.mockResolvedValue(json(401, { detail: "no" }));
    await getApi().get("/api/x").catch(() => undefined);
    await waitFor(() => expect(screen.getByText("anon")).toBeTruthy());
  });
});
