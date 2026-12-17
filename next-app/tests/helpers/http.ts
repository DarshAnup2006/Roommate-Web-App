/**
 * HTTP HELPERS FOR CALLING API ROUTE HANDLERS DIRECTLY
 * ----------------------------------------------------
 * Next.js route handlers are plain functions that take a standard `Request`
 * and return a `Response`. These helpers build requests and read responses so
 * tests can call handlers like `await POST(makeRequest(...), { params })`.
 */

const BASE_URL = "http://localhost:3000";

type RequestOptions = {
  method?: string;
  /** Any JSON-serialisable value. It is sent as the JSON request body. */
  body?: unknown;
  headers?: Record<string, string>;
};

/** Builds a `Request` for the given path (e.g. "/api/houses") with an optional JSON body. */
export function makeRequest(pathWithQuery: string, options: RequestOptions = {}) {
  const { method = "GET", body, headers = {} } = options;
  return new Request(new URL(pathWithQuery, BASE_URL), {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Reads a handler's `Response` into `{ status, body }`, parsing JSON when present. */
export async function readJson<T = any>(response: Response): Promise<{ status: number; body: T }> {
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}
