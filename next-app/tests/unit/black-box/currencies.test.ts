/**
 * UNIT TESTS: BLACK BOX: lib/currencies.ts
 * ----------------------------------------
 * Black-box tests check only inputs and outputs, based on what each function
 * is supposed to do, with no reliance on how it is written inside.
 *
 * Expected behaviour being checked:
 *  - USD is the default currency.
 *  - Only real 3-letter ISO currency codes from the list count as valid.
 *  - Labels look like "Indian Rupee (INR)".
 *  - Currencies are sorted by unit word (Dollar < Euro < Rupee), then by full name.
 */
import { describe, expect, it } from "vitest";
import {
  CURRENCIES,
  CURRENCIES_FOR_SELECT,
  DEFAULT_CURRENCY,
  currencyLabel,
  currencyName,
  currencyUnit,
  isValidCurrency,
  sortCurrencyCodes,
} from "@/lib/currencies";

describe("DEFAULT_CURRENCY", () => {
  // The app's default currency should be US dollars, and it should be a valid code.
  it("is USD and is itself a valid currency", () => {
    expect(DEFAULT_CURRENCY).toBe("USD");
    expect(isValidCurrency(DEFAULT_CURRENCY)).toBe(true);
  });
});

describe("isValidCurrency", () => {
  // Common real currency codes are accepted.
  it.each(["USD", "EUR", "GBP", "INR", "JPY", "ZAR"])("accepts the real code %s", (code) => {
    expect(isValidCurrency(code)).toBe(true);
  });

  // Made-up, empty or badly formatted codes are rejected. Lower case is
  // rejected too: the API upper-cases input before checking it.
  it.each(["", "XYZ", "usd", "US", "USDD", " USD"])("rejects the invalid code %j", (code) => {
    expect(isValidCurrency(code)).toBe(false);
  });

  // Built-in JavaScript property names must not be mistaken for currencies.
  it.each(["toString", "__proto__", "constructor", "hasOwnProperty"])("rejects the object property name %s", (code) => {
    expect(isValidCurrency(code)).toBe(false);
  });
});

describe("currencyName / currencyLabel / currencyUnit", () => {
  // A known code returns its full name and a "Name (CODE)" label.
  it("returns the full name and label for a known code", () => {
    expect(currencyName("INR")).toBe("Indian Rupee");
    expect(currencyLabel("INR")).toBe("Indian Rupee (INR)");
  });

  // An unknown code falls back to the code itself instead of crashing.
  it("falls back to the code itself for an unknown code", () => {
    expect(currencyName("ABC")).toBe("ABC");
    expect(currencyLabel("ABC")).toBe("ABC");
  });

  // The "unit" is the last word of the currency's name.
  it("returns the unit word of a currency name", () => {
    expect(currencyUnit("USD")).toBe("Dollar");
    expect(currencyUnit("INR")).toBe("Rupee");
    expect(currencyUnit("EUR")).toBe("Euro");
  });
});

describe("sortCurrencyCodes", () => {
  // Sorted by unit word first: Dollar, then Euro, then Rupee.
  it("orders currencies by their unit word", () => {
    expect(sortCurrencyCodes(["INR", "EUR", "USD"])).toEqual(["USD", "EUR", "INR"]);
  });

  // Currencies with the same unit word are ordered by full name
  // ("Australian Dollar" < "Canadian Dollar" < "US Dollar").
  it("orders currencies with the same unit by full name", () => {
    expect(sortCurrencyCodes(["USD", "CAD", "AUD"])).toEqual(["AUD", "CAD", "USD"]);
  });

  // Sorting returns a new array and leaves the caller's array unchanged.
  it("does not modify the array passed in", () => {
    const input = ["INR", "USD"];
    sortCurrencyCodes(input);
    expect(input).toEqual(["INR", "USD"]);
  });

  // Empty input gives empty output.
  it("returns an empty array for empty input", () => {
    expect(sortCurrencyCodes([])).toEqual([]);
  });
});

describe("CURRENCIES and CURRENCIES_FOR_SELECT", () => {
  // Every code is three capital letters, no code appears twice, and every entry has a name.
  it("contains unique 3-letter upper-case codes, each with a name", () => {
    const codes = CURRENCIES.map((currency) => currency.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const currency of CURRENCIES) {
      expect(currency.code).toMatch(/^[A-Z]{3}$/);
      expect(currency.name.trim().length).toBeGreaterThan(0);
    }
  });

  // The dropdown list holds the same currencies, sorted alphabetically by name.
  it("lists every currency in the dropdown, sorted by name", () => {
    expect(CURRENCIES_FOR_SELECT).toHaveLength(CURRENCIES.length);
    const names = CURRENCIES_FOR_SELECT.map((currency) => currency.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
