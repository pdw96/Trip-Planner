// check-security.sh가 만든 임시 DB에서만 실행한다.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Client } = require("pg");
const { betterAuth } = require("better-auth");
const { testUtils } = require("better-auth/plugins");

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55439");
assert.equal(url.username, "fixture");
assert.equal(url.search, "");
assert.equal(process.env.DB_CONNECTION, "url");
const { auth } = require("../src/lib/auth.ts");
const {
  savedData,
  viewScope,
  projectSnapshot,
} = require("../src/app/trips/[id]/saved-data.ts");
const {
  getTripDetail,
  getTripPatch,
} = require("../src/db/queries/trip-detail.ts");
const {
  listTripPeople,
  listTripCompanions,
} = require("../src/db/queries/trip-members.ts");
const { detailRegionRows } = require("../src/db/queries/detail-regions.ts");
const {
  listPlaces,
  listCountedPlaces,
} = require("../src/db/queries/places.ts");
const { listTripBases } = require("../src/db/queries/trip-bases.ts");
const {
  listScheduleItemPeople,
} = require("../src/db/queries/schedule-items.ts");
const {
  listBudgetItems,
  getTripBudget,
} = require("../src/db/queries/budget.ts");
const { getHomeTrip } = require("../src/db/queries/home-trip.ts");
const { getTrip, listTrips } = require("../src/db/queries/trips.ts");
const {
  getScheduleItem,
  listScheduleItems,
  setScheduleItemDone,
} = require("../src/db/queries/schedule-items.ts");
const {
  getActualInput,
  getBudgetSettingsInput,
  getExtraItem,
} = require("../src/db/queries/budget.ts");
const client = new Client({ connectionString: url.href });
const query = (sql, params) => client.query(sql, params);

async function checkSession(userId, anotherId) {
  const requestSession = (headers) => auth.api.getSession({ headers });
  const helper = betterAuth({ ...auth.options, plugins: [testUtils()] });
  const { test } = await helper.$context;
  const { headers } = await test.login({ userId });
  const read = () => auth.api.getSession({ headers: new Headers(headers) });
  const first = await read();
  assert.equal(first?.user.id, userId);
  assert.equal(await requestSession(new Headers()), null);
  const bad = new Headers(headers);
  const key = (await auth.$context).authCookies.sessionToken.name;
  const raw = bad
    .get("cookie")
    .split(";")
    .map((s) => s.trim())
    .find((c) => c.startsWith(`${key}=`));
  assert.ok(raw);
  bad.set("cookie", raw.replace(`${key}=`, `${key}=changed`));
  assert.equal(await requestSession(bad), null);
  assert.equal(
    await requestSession(
      new Headers({ cookie: `${key}=${first.session.token}` }),
    ),
    null,
  );
  const another = await test.login({ userId: anotherId });
  const sessions = await Promise.all(
    Array.from({ length: 32 }, (_, i) =>
      requestSession(new Headers(i % 2 ? headers : another.headers)),
    ),
  );
  for (const [i, value] of sessions.entries())
    assert.equal(value.user.id, i % 2 ? userId : anotherId);
  const other = await test.login({ userId });
  const otherRead = () =>
    auth.api.getSession({ headers: new Headers(other.headers) });
  const second = await otherRead();
  assert.equal(second.user.id, userId);
  assert.notEqual(second.session.id, (await read()).session.id);
  await query('UPDATE "user" SET name=$2 WHERE id=$1', [userId, "renamed"]);
  assert.equal((await read()).user.name, "renamed");
  await query("DELETE FROM session WHERE id=$1", [second.session.id]);
  assert.equal(await otherRead(), null);
  assert.equal((await read()).user.name, "renamed");
  // 갱신 구간에서는 Better Auth의 만료 연장과 쿠키 처리를 사용한다.
  const soon = new Date(Date.now() + 60000);
  await query("UPDATE session SET expires_at=$1 WHERE id=$2", [
    soon,
    first.session.id,
  ]);
  assert.ok((await read()).session.expiresAt > soon);

  assert.equal((await read()).user.id, userId);
  const result = await query(
    "UPDATE session SET expires_at=$1 WHERE user_id=$2 RETURNING ip_address IS NULL AND user_agent IS NULL AS private",
    [new Date(Date.now() - 3600000).toISOString(), userId],
  );
  assert.deepEqual(result.rows, [{ private: true }]);
  assert.ok((await read()) === null, "만료된 세션은 거부해야 한다");
}

async function run() {
  await client.connect();
  const owner = randomUUID(),
    editor = randomUUID(),
    viewer = randomUUID(),
    other = randomUUID();
  for (const id of [owner, editor, viewer, other]) {
    await query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)', [
      id,
      `${id}@example.invalid`,
    ]);
  }
  const trip = randomUUID();
  await query(
    "INSERT INTO trips(id,user_id,title,start_date,end_date) VALUES ($1,$2,'sample',current_date,current_date+1)",
    [trip, owner],
  );
  await query(
    "INSERT INTO trip_members(trip_id,user_id,role) VALUES ($1,$2,'editor'),($1,$3,'viewer')",
    [trip, editor, viewer],
  );
  await query(
    "INSERT INTO trip_budgets(trip_id,currency,local_currency,planned_rate) VALUES ($1,'KRW','USD',1350)",
    [trip],
  );
  const shared = randomUUID(),
    personal = randomUUID();
  for (const [id, user] of [
    [shared, null],
    [personal, viewer],
  ]) {
    await query(
      "INSERT INTO schedule_items(id,trip_id,date,title,for_user_id) VALUES ($1,$2,current_date,'sample',$3)",
      [id, trip, user],
    );
    await query(
      "INSERT INTO budget_items(id,trip_id,title,estimate_amount,estimate_currency,owner_user_id) VALUES ($1,$2,'sample',100,'KRW',$3)",
      [id, trip, user],
    );
  }
  const {
    rows: [day],
  } = await query(
    "SELECT current_date::text AS today, (current_date+1)::text AS tomorrow",
  );
  assert.deepEqual(await getHomeTrip(other, day.today), {
    next: null,
    none: true,
    hasMemories: false,
  });
  for (const id of [owner, editor, viewer]) {
    const { next } = await getHomeTrip(id, day.today);
    assert.equal(next.id, trip);
    assert.equal(next.hasPlaces, false);
    assert.equal(next.isOwner, id === owner);
    assert.deepEqual(
      next.people,
      (await listTripCompanions(id))
        .filter((p) => p.tripId === trip)
        .map((p) => p.name),
    );
  }
  assert.deepEqual(await getHomeTrip(owner, "2100-01-01"), {
    next: null,
    none: false,
    hasMemories: true,
  });
  await query(
    "UPDATE trips SET invite_token_created_at=now(), invite_token_hash=$2 WHERE id=$1",
    [trip, randomUUID()],
  );
  assert.ok((await getTripDetail(owner, trip)).inviteCreatedAt instanceof Date);
  for (const id of [editor, viewer])
    assert.equal((await getTripDetail(id, trip)).inviteCreatedAt, null);
  await query("UPDATE trips SET invite_token_hash=NULL WHERE id=$1", [trip]);
  assert.equal((await getTripDetail(owner, trip)).inviteCreatedAt, null);
  const nextItem = randomUUID();
  await query(
    "INSERT INTO schedule_items(id,trip_id,date,title) VALUES ($1,$2,current_date+1,'next')",
    [nextItem, trip],
  );
  await query(
    "INSERT INTO trip_personal_budgets(trip_id,user_id,currency,total_amount) VALUES ($1,$2,'KRW',12345)",
    [trip, viewer],
  );
  await query(
    "UPDATE budget_items SET actual_amount=54321,actual_currency='USD',actual_rate=1234567890.1234567890,actual_rate_source='manual',actual_paid_on=current_date WHERE id=$1",
    [personal],
  );
  const place = randomUUID();
  await query(
    "INSERT INTO places(id,trip_id,google_place_id,label,coords_fetched_at,category,lat,lng) VALUES ($1,$2,'test','sample',now(),'lodging',37.5,127.1)",
    [place, trip],
  );
  await query(
    "INSERT INTO trip_bases(trip_id,place_id,start_date) VALUES ($1,$2,current_date)",
    [trip, place],
  );
  assert.equal((await getHomeTrip(owner, day.today)).next.hasPlaces, true);
  await query("UPDATE schedule_items SET place_id=$2 WHERE id=$1", [
    shared,
    place,
  ]);
  await query(
    "INSERT INTO trip_bases(trip_id,start_date,place_id) VALUES ($1,current_date-1,$2),($1,current_date+1,$2)",
    [trip, place],
  );
  for (const [role, user, canRead, canEdit] of [
    ["owner", owner, true, true],
    ["editor", editor, true, true],
    ["viewer", viewer, true, false],
    ["other", other, false, false],
  ]) {
    const record = await getTrip(user, trip);
    assert.equal(!!record, canRead, role);
    if (record) assert.equal(record.canEdit, canEdit, role);
    const all = await listScheduleItems(user, trip);
    const detail = await getTripDetail(user, trip);
    const patch = await savedData(user, trip);
    assert.equal(!!patch, canRead, role);
    if (canRead) {
      assert.equal(patch.scope, viewScope(user, detail));
      assert.deepEqual(patch, projectSnapshot(user, detail));
      const compact = await getTripPatch(user, trip);
      assert.equal("places" in compact, false);
      assert.match(compact.structure, /^[a-f0-9]{64}$/);
      for (const item of compact.items)
        assert.deepEqual(Object.keys(item).sort(), ["date", "done", "id"]);
      assert.equal(!!patch.rows[personal], user === viewer);
      assert.equal(patch.budget.config.myTotal, user === viewer ? 12345 : null);
      assert.equal(
        patch.rows[shared].done,
        detail.items.find((i) => i.id === shared).done,
      );
      assert.equal(JSON.stringify(patch).includes(personal), user === viewer);
    }
    if (detail)
      assert.deepEqual(
        detailRegionRows(detail),
        await listCountedPlaces(user, [trip]),
        role,
      );
    const settings = await getBudgetSettingsInput(user, trip);
    assert.deepEqual(
      settings,
      canRead
        ? {
            trip: { userId: owner, canEdit },
            config: { mode: detail.config.mode },
          }
        : null,
    );
    assert.equal(
      !!(await getActualInput(user, trip, personal, "mine")),
      user === viewer,
    );
    assert.equal(
      !!(await getActualInput(user, trip, shared, "shared")),
      canRead,
    );
    assert.equal(await getActualInput(user, trip, randomUUID(), "mine"), null);
    assert.equal(
      (await listTrips(user)).some((t) => t.id === trip),
      canRead,
      role,
    );
    assert.equal(
      (await listTripCompanions(user)).some((t) => t.tripId === trip),
      canRead,
      role,
    );
    if (!canRead) assert.equal(detail, null);
    else
      assert.deepEqual(
        detail,
        {
          trip: record,
          structure: (await getTripPatch(user, trip)).structure,
          inviteCreatedAt: null,
          items: all,
          people: await listTripPeople(user, trip),
          itemPeople: await listScheduleItemPeople(user, trip),
          config: await getTripBudget(user, trip),
          expenses: await listBudgetItems(user, trip),
          places: await listPlaces(user, trip),
          bases: await listTripBases(user, trip),
        },
        role,
      );
    for (const date of [day.today, day.tomorrow]) {
      const daily = await listScheduleItems(user, trip, date);
      assert.deepEqual(
        daily,
        all.filter((item) => item.date === date),
        role,
      );
      assert.equal(
        daily.length,
        !canRead ? 0 : date === day.today && user === viewer ? 2 : 1,
        role,
      );
    }
    for (const id of [shared, personal]) {
      const visible = id === shared ? canRead : user === viewer;
      const writable = id === shared ? canEdit : user === viewer;
      assert.equal(!!(await getExtraItem(user, trip, id)), visible, role);
      assert.equal(!!(await getScheduleItem(user, trip, id)), visible, role);
      const before = (
        await query("SELECT done FROM schedule_items WHERE id=$1", [id])
      ).rows[0].done;
      assert.equal(
        await setScheduleItemDone(user, trip, id, !before),
        writable,
        role,
      );
      const after = (
        await query("SELECT done FROM schedule_items WHERE id=$1", [id])
      ).rows[0].done;
      assert.equal(after, writable ? !before : before, role);
    }
  }
  await query(
    "INSERT INTO schedule_item_people(schedule_item_id,user_id) VALUES ($1,$2)",
    [personal, editor],
  );
  await query(
    "INSERT INTO budget_items(trip_id,schedule_item_id,actual_amount,actual_currency,owner_user_id) VALUES ($1,$2,100,'KRW',NULL),($1,$2,200,'KRW',$3)",
    [trip, shared, viewer],
  );
  for (const user of [owner, editor, viewer]) {
    const patch = await savedData(user, trip);
    assert.equal(patch.rows[shared].money.shared.actual.amount, 100);
    assert.equal(
      patch.rows[shared].money.mine?.actual.amount,
      user === viewer ? 200 : undefined,
    );
    const mine = await getActualInput(user, trip, shared, "mine");
    assert.equal(mine.previous?.amount, user === viewer ? 200 : undefined);
    assert.equal(
      (await getActualInput(user, trip, shared, "shared")).previous.amount,
      100,
    );
  }
  const previous = await savedData(editor, trip);
  await query("UPDATE schedule_items SET done=NOT done WHERE id=$1", [shared]);
  const marked = await savedData(editor, trip);
  assert.equal(marked.scope, previous.scope);
  assert.notEqual(marked.rows[shared].done, previous.rows[shared].done);
  await query("UPDATE schedule_items SET title='changed' WHERE id=$1", [
    shared,
  ]);
  const renamed = await savedData(editor, trip);
  assert.notEqual(renamed.scope, marked.scope);
  await query("UPDATE places SET label='new label' WHERE id=$1", [place]);
  const relocated = await savedData(editor, trip);
  assert.notEqual(relocated.scope, renamed.scope);
  assert.deepEqual(
    relocated,
    projectSnapshot(editor, await getTripDetail(editor, trip)),
  );
  console.log("저장용 축소 조회와 전체 화면 일치 및 구조 변경 감지 통과");
  const sharedDetail = await getTripDetail(editor, trip);
  assert.deepEqual(sharedDetail.itemPeople, [
    { itemId: personal, userId: editor },
  ]);
  assert.equal(sharedDetail.items.length, 3);
  assert.equal(sharedDetail.expenses.length, 2);
  await query("DELETE FROM trip_members WHERE trip_id=$1 AND user_id=$2", [
    trip,
    editor,
  ]);
  assert.equal(await getTripDetail(editor, trip), null);
  assert.equal(await savedData(editor, trip), null);
  console.log("부분 갱신의 개인 일정·금액 격리 및 참여 해제 검사 통과");
  assert.equal((await getHomeTrip(editor, day.today)).next, null);
  await query("DELETE FROM trip_budgets WHERE trip_id=$1", [trip]);
  assert.equal((await getTripDetail(owner, trip)).config, null);
  assert.equal((await getBudgetSettingsInput(owner, trip)).config, null);
  assert.equal(
    (await getActualInput(owner, trip, shared, "shared")).settings,
    null,
  );
  await query(
    "DELETE FROM trip_bases WHERE trip_id=$1 AND start_date=current_date",
    [trip],
  );
  assert.deepEqual(
    detailRegionRows(await getTripDetail(owner, trip)),
    await listCountedPlaces(owner, [trip]),
  );
  await query(
    "UPDATE trip_bases SET place_id=NULL WHERE trip_id=$1 AND start_date<current_date",
    [trip],
  );
  assert.deepEqual(
    detailRegionRows(await getTripDetail(owner, trip)),
    await listCountedPlaces(owner, [trip]),
  );
  const detached = randomUUID();
  await query(
    "INSERT INTO trips(id,user_id,title,start_date,end_date,detached_at) VALUES ($1,$2,'record',current_date-1,current_date+1,now())",
    [detached, other],
  );
  assert.deepEqual(await getHomeTrip(other, day.today), {
    next: null,
    none: false,
    hasMemories: false,
  });
  await query("UPDATE trips SET user_id=$1 WHERE id=$2", [owner, detached]);
  assert.equal((await getHomeTrip(owner, day.today)).next.id, trip);
  await checkSession(viewer, owner);
  console.log(process.env.TZ, "일정·예산 권한 및 세션 검사 통과");
}
run().finally(() => client.end());
