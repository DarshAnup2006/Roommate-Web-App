/**
 * UNIT TESTS: WHITE BOX: route() error handling in lib/api.ts
 * -----------------------------------------------------------
 * route() wraps every API handler. Its catch block has these branches:
 *
 *   error is an Error?    yes -> use error.message   | no -> "Something went wrong"
 *   message matches /unauthorized|not authenticated/i -> 401, otherwise 400
 *
 * Each test drives one combination of those branches.
 */
import { describe, expect, it } from "vitest";
import { ok, route } from "@/lib/api";
import { readJson } from "../../helpers/http";

/** Runs route() with a handler that throws the given value. */
async function routeThatThrows(value: unknown) {
  return readJson(
    await route(async () => {
      throw value;
    }),
  );
}

describe("route() branches", () => {
  // Branch: no error -> try block returns the handler's response as-is.
  it("returns the handler response when nothing is thrown", async () => {
    expect(await readJson(await route(async () => ok({ a: 1 })))).toEqual({ status: 200, body: { a: 1 } });
  });

  // Branch: Error whose message contains "Unauthorized" -> 401.
  it("maps an 'Unauthorized' error to 401", async () => {
    expect(await routeThatThrows(new Error("Unauthorized"))).toEqual({ status: 401, body: { error: "Unauthorized" } });
  });

  // Branch: the regex ignores case, so "unauthorized" in lower case also gives 401.
  it("matches 'unauthorized' case-insensitively", async () => {
    expect((await routeThatThrows(new Error("request unauthorized here"))).status).toBe(401);
  });

  // Branch: the second alternative in the regex, "not authenticated" -> 401.
  it("maps a 'Not authenticated' error to 401", async () => {
    expect((await routeThatThrows(new Error("Not Authenticated"))).status).toBe(401);
  });

  // Branch: any other Error -> 400 with the error's own message.
  it("maps any other Error to 400 with its message", async () => {
    expect(await routeThatThrows(new Error("House not found"))).toEqual({ status: 400, body: { error: "House not found" } });
  });

  // Branch: something that isn't an Error (a string) is thrown -> generic message, 400.
  it("uses a generic message when a non-Error value is thrown", async () => {
    expect(await routeThatThrows("plain string")).toEqual({ status: 400, body: { error: "Something went wrong" } });
  });

  // Branch: a non-Error value is never checked for "unauthorized", so even
  // the string "Unauthorized" gives 400, not 401.
  it("does not treat a thrown plain string 'Unauthorized' as 401", async () => {
    expect((await routeThatThrows("Unauthorized")).status).toBe(400);
  });
});
