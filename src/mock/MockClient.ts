import type { ApiClient } from "../api/client";

const nope = (): never => {
  throw new Error("MockClient not implemented yet (Task 4)");
};

/** Placeholder; Task 4 replaces this file with the real in-memory backend. */
export class MockClient implements ApiClient {
  get<T>(): Promise<T> { return nope(); }
  getPage<T>(): Promise<{ items: T[]; total: number }> { return nope(); }
  getWithTotal<T>(): Promise<{ data: T; total: number }> { return nope(); }
  post<T>(): Promise<T> { return nope(); }
  patch<T>(): Promise<T> { return nope(); }
  put<T>(): Promise<T> { return nope(); }
  del(): Promise<void> { return nope(); }
  upload<T>(): Promise<T> { return nope(); }
  download(): Promise<{ uri: string; filename: string }> { return nope(); }
}
