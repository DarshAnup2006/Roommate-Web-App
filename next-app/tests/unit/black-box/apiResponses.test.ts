/**
 * UNIT TESTS: BLACK BOX: lib/api.ts response helpers
 * ---------------------------------------------------
 * Checks that each helper returns the documented HTTP status code and JSON
 * body. Only the returned Response is inspected.
 *
 *   ok(data)        -> 200 + data
 *   message(text)   -> 200 + { message }
 *   badRequest(e)   -> 400 + { error }
 *   unauthorized()  -> 401 + { error: "Unauthorized" }
 *   serverError()   -> 500 + { error: "Something went wrong" }
 *   route(handler)  -> handler's response, or a JSON error if it throws
 */
import { describe, expect, it } from "vitest";
import { badRequest, message, ok, route, serverError, unauthorized } from "@/lib/api";
import { readJson } from "../../helpers/http";

describe("lib/api response helpers", () => {
  // ok() returns the data as JSON with status 200.
  it("ok() returns 200 with the given data", async () => {
    const result = await readJson(ok({ id: "abc", count: 2 }));
    expect(result).toEqual({ status: 200, body: { id: "abc", count: 2 } });
  });

  // ok() can be given a different status, e.g. 201 Created.
  it("ok() respects a custom status", async () => {
    const result = await readJson(ok({ created: true }, { status: 201 }));
    expect(result.status).toBe(201);
  });

  // ok() returns a JSON content-type so the browser parses it correctly.
  it("ok() sets a JSON content type", () => {
    expect(ok({}).headers.get("content-type")).toContain("application/json");
  });

  // message() wraps plain text as { message }.
  it("message() returns { message } with status 200", async () => {
    expect(await readJson(message("Invite created"))).toEqual({ status: 200, body: { message: "Invite created" } });
  });

  // badRequest() returns status 400 with the error text.
  it("badRequest() returns 400 with { error }", async () => {
    expect(await readJson(badRequest("Name is required"))).toEqual({ status: 400, body: { error: "Name is required" } });
  });

  // unauthorized() returns 401 with "Unauthorized" by default, or a custom message.
  it("unauthorized() returns 401 with a default or custom message", async () => {
    expect(await readJson(unauthorized())).toEqual({ status: 401, body: { error: "Unauthorized" } });
    expect((await readJson(unauthorized("Please log in"))).body).toEqual({ error: "Please log in" });
  });

  // serverError() returns 500 with a generic message by default.
  it("serverError() returns 500 with a default message", async () => {
    expect(await readJson(serverError())).toEqual({ status: 500, body: { error: "Something went wrong" } });
  });
});

describe("route()", () => {
  // When the wrapped handler succeeds, its response is passed through unchanged.
  it("passes through a successful handler's response", async () => {
    const result = await readJson(await route(async () => ok({ fine: true })));
    expect(result).toEqual({ status: 200, body: { fine: true } });
  });

  // When the wrapped handler throws, the caller gets a JSON error instead of a crash.
  it("turns a thrown error into a JSON error response", async () => {
    const result = await readJson(
      await route(async () => {
        throw new Error("House name is required");
      }),
    );
    expect(result).toEqual({ status: 400, body: { error: "House name is required" } });
  });
});
