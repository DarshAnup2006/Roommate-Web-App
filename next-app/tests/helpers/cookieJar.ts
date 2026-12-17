/**
 * IN-MEMORY COOKIE JAR
 * --------------------
 * The app reads and writes the login cookie through `cookies()` from
 * `next/headers`, which only works inside a real Next.js request. Tests swap
 * that function for this simple jar, e.g.:
 *
 *   vi.mock("next/headers", async () => {
 *     const { cookieJar } = await import("../helpers/cookieJar");
 *     return { cookies: () => cookieJar };
 *   });
 *
 * Tests can then "log in" as a user by putting their session token in the jar,
 * and check what the app stored (value and cookie options).
 */

export const SESSION_COOKIE = "nest.session";
export const GOOGLE_STATE_COOKIE = "nest.google_oauth_state";

type StoredCookie = { name: string; value: string; options?: Record<string, unknown> };

const store = new Map<string, StoredCookie>();

export const cookieJar = {
  /** Same shape as Next's cookies().get(): returns { name, value } or undefined. */
  get(name: string): StoredCookie | undefined {
    return store.get(name);
  },
  /** Same call shape as Next's cookies().set(name, value, options). */
  set(name: string, value: string, options?: Record<string, unknown>) {
    store.set(name, { name, value, options });
  },
  /** Same as Next's cookies().delete(name). */
  delete(name: string) {
    store.delete(name);
  },
  has(name: string) {
    return store.has(name);
  },
  /** Test-only helper: remove every cookie (i.e. "log out" of the test session). */
  clear() {
    store.clear();
  },
};
