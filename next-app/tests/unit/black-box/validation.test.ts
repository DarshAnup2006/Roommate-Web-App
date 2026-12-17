/**
 * UNIT TESTS: BLACK BOX: lib/validation.ts
 * ----------------------------------------
 * Checks the limits for amounts, weeks and chore difficulty using only
 * inputs and outputs: the smallest and largest allowed values, and the
 * values just outside them.
 */
import { describe, expect, it } from "vitest";
import { MAX_AMOUNT, MAX_WEEKS, parseAmount, parseDifficulty, parseWeeks } from "@/lib/validation";

describe("parseAmount", () => {
  // The smallest and largest amounts are accepted, and extra decimals are rounded to cents.
  it("accepts valid amounts and rounds to 2 decimals", () => {
    expect(parseAmount(0.01)).toBe(0.01);
    expect(parseAmount(MAX_AMOUNT)).toBe(MAX_AMOUNT);
    expect(parseAmount("12.345")).toBe(12.35);
  });

  // Negative amounts, amounts that round to 0.00, amounts too large for the database, and text are rejected.
  it.each([-5, -0.01, 0, 0.001, 100_000_000, Infinity, NaN, "abc"])("rejects %s", (value) => {
    expect(() => parseAmount(value)).toThrow("Please enter an amount between 0.01 and 99,999,999.99.");
  });
});

describe("parseWeeks", () => {
  // There is no limit other than the largest integer the database can store.
  it.each([1, 52, 53, 1000, MAX_WEEKS])("accepts %s", (value) => {
    expect(parseWeeks(value)).toBe(value);
  });

  // Zero, negatives, decimals, text and numbers too large for the database are rejected.
  it.each([0, -1, 2.5, "abc", "", MAX_WEEKS + 1, Infinity])("rejects %j", (value) => {
    expect(() => parseWeeks(value)).toThrow("Weeks must be a whole number from 1 to 2,147,483,647.");
  });
});

describe("parseDifficulty", () => {
  // Every slider position is accepted.
  it.each([1, 2, 3, 4, 5])("accepts %s", (value) => {
    expect(parseDifficulty(value)).toBe(value);
  });

  // Anything the slider can't produce is rejected.
  it.each([0, 6, 99, -3, 2.5, "abc"])("rejects %s", (value) => {
    expect(() => parseDifficulty(value)).toThrow("Difficulty must be a whole number from 1 to 5.");
  });
});
