import { createContext, useContext, type ReactNode } from "react";
import { getApi, type ApiClient } from "./client";

const ApiContext = createContext<ApiClient | null>(null);

/** Supplies the API client; pass `client` in tests, otherwise `getApi()`. */
export function ApiProvider({ client, children }: { client?: ApiClient; children: ReactNode }) {
  return <ApiContext.Provider value={client ?? getApi()}>{children}</ApiContext.Provider>;
}

export function useApi(): ApiClient {
  return useContext(ApiContext) ?? getApi();
}
