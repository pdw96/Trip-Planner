import assert from "node:assert/strict";
import { test } from "node:test";
import { keyMatches, kstDate, shapeStats } from "./stats-shape.ts";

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
    activeUsers: { last7Days: 1, last30Days: 2 },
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
      { country: "JP", trips: 1 },
      { country: null, trips: 1 },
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
const labelRegion = ({ countryPlaceId, regionPlaceId }) =>
  names[regionPlaceId ?? countryPlaceId] ?? "지역 모름";

test("kstDate uses Asia/Seoul", () => {
  assert.equal(kstDate(new Date("2026-12-01T15:30:00Z")), "2026-12-02");
  assert.equal(kstDate(new Date("2026-12-01T14:59:00Z")), "2026-12-01");
});

test("keyMatches rejects missing given", () => {
  assert.equal(keyMatches(null, "secret"), false);
  assert.equal(keyMatches("", "secret"), false);
});

test("keyMatches rejects empty expected", () => {
  assert.equal(keyMatches("", ""), false);
  assert.equal(keyMatches("anything", undefined), false);
  assert.equal(keyMatches("anything", ""), false);
});

test("keyMatches rejects different key", () => {
  assert.equal(keyMatches("secret2", "secret"), false);
  assert.equal(keyMatches("secre", "secret"), false);
});

test("keyMatches accepts same key", () => {
  assert.equal(keyMatches("secret", "secret"), true);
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
