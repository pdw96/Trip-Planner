import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COUNTRY_CODES,
  COUNTRY_CURRENCY,
  countryCurrency,
  isCountryCode,
} from "./countries.ts";

test("lists the 249 assigned ISO 3166-1 alpha-2 codes", () => {
  assert.equal(COUNTRY_CODES.length, 249);
  assert.equal(new Set(COUNTRY_CODES).size, 249);
  for (const code of COUNTRY_CODES) assert.match(code, /^[A-Z]{2}$/);
  for (const code of ["KR", "GU", "BQ", "SS", "AQ"]) {
    assert.ok(COUNTRY_CODES.includes(code), code);
  }
  assert.ok(!COUNTRY_CODES.includes("XK"));
});

test("isCountryCode accepts only listed upper-case codes", () => {
  assert.equal(isCountryCode("KR"), true);
  for (const value of ["kr", "", "KOR", "ZZ", " KR", "XK"]) {
    assert.equal(isCountryCode(value), false, value);
  }
});

test("countryCurrency maps countries to supported currencies", () => {
  assert.equal(countryCurrency("KR"), "KRW");
  assert.equal(countryCurrency("JP"), "JPY");
  assert.equal(countryCurrency("BG"), "EUR");
  assert.equal(countryCurrency("GU"), "USD");
  assert.equal(countryCurrency("LI"), "CHF");
  assert.equal(countryCurrency("TW"), "TWD");
  assert.equal(countryCurrency("MN"), null);
  assert.equal(countryCurrency("MO"), null);
  assert.equal(countryCurrency("ZZ"), null);
});

test("every currency table key is a listed country", () => {
  for (const code of Object.keys(COUNTRY_CURRENCY)) {
    assert.ok(isCountryCode(code), code);
  }
});
