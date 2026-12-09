import assert from "node:assert/strict";
import { test } from "node:test";
import { shapeStats } from "./stats-shape.ts";

function raw(overrides = {}) {
  return {
    totals: {
      users: 3,
      trips: 2,
      records: 1,
      places: 2,
      scheduleItems: 1,
      budgetItems: 0,
      members: 1,
    },
    weeklySignups: [
      { week: "2026-11-02", users: 2 },
      { week: "2026-11-30", users: 1 },
    ],
    activeUsers: { last7Days: 1 },
    featureUsage: {
      members: 1,
      inviteLink: 0,
      budget: 1,
      personalBudget: 0,
      privateSchedule: 1,
      expenses: 0,
      lodging: 0,
    },
    tripLength: [
      { days: "1", trips: 1 },
      { days: "2-3", trips: 1 },
    ],
    tripCountries: [
      { countryPlaceId: "jp", trips: 1 },
      { countryPlaceId: null, trips: 1 },
    ],
    placeRegions: [
      { countryPlaceId: "c1", regionPlaceId: "r1", places: 2 },
      { countryPlaceId: "c1", regionPlaceId: "r2", places: 3 },
      { countryPlaceId: "c2", regionPlaceId: null, places: 1 },
      { countryPlaceId: null, regionPlaceId: null, places: 4 },
    ],
    placeCategories: [{ category: "food", places: 1 }],
    budgetSetup: [{ mode: "shared", currency: "KRW", trips: 1 }],
    funnel: [
      {
        month: "2026-11",
        signedUp: 2,
        createdTrip: 2,
        addedPlace: 1,
        addedMember: 1,
      },
    ],
    ...overrides,
  };
}

const names = {
  r1: "일본 · 후쿠오카현",
  r2: "일본 · 후쿠오카현",
  c2: "싱가포르",
};
const labelRegion = ({ countryPlaceId, regionPlaceId }) => ({
  countryCode: ["jp", "jp2"].includes(countryPlaceId) ? "JP" : null,
  label: names[regionPlaceId ?? countryPlaceId] ?? "지역 모름",
});

test("shapeStats names regions and merges same name", () => {
  const out = shapeStats(raw(), labelRegion, "2026-12-02");
  assert.deepEqual(out.placeRegions, [
    { region: "일본 · 후쿠오카현", places: 5 },
    { region: "지역 비어 있음", places: 4 },
    { region: "싱가포르", places: 1 },
  ]);
  assert.equal(out.asOfDate, "2026-12-02");
});

test("shapeStats marks empty region", () => {
  const out = shapeStats(
    raw({
      placeRegions: [{ countryPlaceId: null, regionPlaceId: null, places: 2 }],
    }),
    () => "불리면 안 됨",
    "2026-12-02",
  );
  assert.deepEqual(out.placeRegions, [{ region: "지역 비어 있음", places: 2 }]);
});

test("shapeStats computes shares and averages", () => {
  const out = shapeStats(raw(), labelRegion, "2026-12-02");
  assert.deepEqual(out.featureUsage.members, { trips: 1, share: 0.5 });
  assert.deepEqual(out.featureUsage.inviteLink, { trips: 0, share: 0 });
  assert.equal(out.totals.avgTripsPerUser, 2 / 3);
  assert.equal(out.totals.avgPlacesPerTrip, 1);
  assert.equal(out.totals.users, 3);
});

test("shapeStats returns null share when no trips", () => {
  const empty = raw({
    totals: {
      users: 0,
      trips: 0,
      records: 0,
      places: 0,
      scheduleItems: 0,
      budgetItems: 0,
      members: 0,
    },
    featureUsage: {
      members: 0,
      inviteLink: 0,
      budget: 0,
      personalBudget: 0,
      privateSchedule: 0,
      expenses: 0,
      lodging: 0,
    },
  });
  const out = shapeStats(empty, labelRegion, "2026-12-02");
  for (const usage of Object.values(out.featureUsage)) {
    assert.deepEqual(usage, { trips: 0, share: null });
  }
  assert.equal(out.totals.avgTripsPerUser, null);
  assert.equal(out.totals.avgPlacesPerTrip, null);
});

test("shapeStats output has no id-like fields", () => {
  const json = JSON.stringify(shapeStats(raw(), labelRegion, "2026-12-02"));
  for (const word of ["PlaceId", "userId", "tripId", "email", '"c1"', '"r1"']) {
    assert.ok(!json.includes(word), word);
  }
});

test("activeUsers has only last7Days (#194: 30-day count removed)", () => {
  const out = shapeStats(
    raw({ activeUsers: { last7Days: 1, last30Days: 2 } }),
    () => ({ countryCode: null, label: "x" }),
    "2026-12-05",
  );
  assert.deepEqual(out.activeUsers, { last7Days: 1 });
});

test("tripCountries merges place ids by country code, null last", () => {
  const out = shapeStats(
    raw({
      tripCountries: [
        { countryPlaceId: null, trips: 3 },
        { countryPlaceId: "jp", trips: 2 },
        { countryPlaceId: "jp2", trips: 1 },
      ],
    }),
    labelRegion,
    "2026-12-02",
  );
  assert.deepEqual(out.tripCountries, [
    { country: "JP", trips: 3 },
    { country: null, trips: 3 },
  ]);
});

test("tripCountries merges every place id that maps to KR", () => {
  const krRegion = ({ countryPlaceId }) => ({
    countryCode:
      countryPlaceId === "kr" || countryPlaceId === "kr2" ? "KR" : null,
    label: "",
  });
  const out = shapeStats(
    raw({
      tripCountries: [
        { countryPlaceId: "kr", trips: 2 },
        { countryPlaceId: "kr2", trips: 1 },
      ],
    }),
    krRegion,
    "2026-12-02",
  );
  assert.deepEqual(out.tripCountries, [{ country: "KR", trips: 3 }]);
});

test("tripCountries orders ties between non-null codes by code", () => {
  const byCode = ({ countryPlaceId }) => ({
    countryCode: countryPlaceId.toUpperCase(),
    label: "",
  });
  const out = shapeStats(
    raw({
      tripCountries: [
        { countryPlaceId: "th", trips: 1 },
        { countryPlaceId: "jp", trips: 1 },
        { countryPlaceId: "kr", trips: 2 },
      ],
    }),
    byCode,
    "2026-12-02",
  );
  assert.deepEqual(out.tripCountries, [
    { country: "KR", trips: 2 },
    { country: "JP", trips: 1 },
    { country: "TH", trips: 1 },
  ]);
});
