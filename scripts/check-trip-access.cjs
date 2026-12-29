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
const { getTrip } = require("../src/db/queries/trips.ts");
const {
  getScheduleItem,
  setScheduleItemDone,
} = require("../src/db/queries/schedule-items.ts");
const { getExtraItem } = require("../src/db/queries/budget.ts");
const client = new Client({ connectionString: url.href });
const query = (sql, params) => client.query(sql, params);

async function checkSession(userId) {
  const helper = betterAuth({ ...auth.options, plugins: [testUtils()] });
  const { test } = await helper.$context;
  const { headers } = await test.login({ userId });
  const read = () => auth.api.getSession({ headers: new Headers(headers) });
  assert.equal((await read())?.user.id, userId);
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
    "INSERT INTO trips(id,user_id,title,start_date,end_date) VALUES ($1,$2,'sample',current_date,current_date)",
    [trip, owner],
  );
  await query(
    "INSERT INTO trip_members(trip_id,user_id,role) VALUES ($1,$2,'editor'),($1,$3,'viewer')",
    [trip, editor, viewer],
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
  for (const [role, user, canRead, canEdit] of [
    ["owner", owner, true, true],
    ["editor", editor, true, true],
    ["viewer", viewer, true, false],
    ["other", other, false, false],
  ]) {
    const record = await getTrip(user, trip);
    assert.equal(!!record, canRead, role);
    if (record) assert.equal(record.canEdit, canEdit, role);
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
  await checkSession(viewer);
  console.log(process.env.TZ, "일정·예산 권한 및 세션 검사 통과");
}
run().finally(() => client.end());
