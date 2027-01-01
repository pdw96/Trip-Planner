// check-security.sh의 격리된 임시 DB 전용. 앱 풀의 두 연결 외에 잠금 제어용 연결을 둔다.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { test, before, after } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");
const { Client } = require("pg");

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55439");
assert.equal(url.username, "fixture");
assert.equal(url.search, "");
assert.equal(process.env.DB_CONNECTION, "url");
const { db } = require("../src/db/index.ts");
const {
  upsertTripBudget,
  setPersonalBudget,
  createExtraItem,
  setScheduleItemAmounts,
  setScheduleItemActual,
} = require("../src/db/queries/budget.ts");
const {
  leaveTrip,
  joinTrip,
  setInviteTokenHash,
  removeMember,
} = require("../src/db/queries/trip-members.ts");
const { deleteTrip } = require("../src/db/queries/trips.ts");
const { deleteUserAccount } = require("../src/db/queries/user-deletion.ts");
const {
  createBoneItem,
  deleteScheduleItem,
  leaveScheduleItem,
  setScheduleItemPeople,
} = require("../src/db/queries/schedule-items.ts");
const control = new Client({ connectionString: url.href });
const query = (sql, params) => control.query(sql, params);
before(async () => {
  await control.connect();
  // 참여는 멤버 추가 직전, 금액·일정은 외래 키 확인 후 커밋 직전에 멈춘다. 테이블 잠금은
  // 스냅숏을 얻기 전에 대기할 수도 있어 기록 삭제와 새 쓰기의 경합을 놓친다.
  await query(`
    CREATE FUNCTION pause_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock_shared(931, TG_ARGV[0]::int);
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;
    CREATE CONSTRAINT TRIGGER pause_amount AFTER UPDATE ON budget_items DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('8');
    CREATE CONSTRAINT TRIGGER pause_personal AFTER INSERT ON trip_personal_budgets DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('7');
    CREATE CONSTRAINT TRIGGER pause_currency AFTER UPDATE ON trip_budgets DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('5');
    CREATE TRIGGER pause_withdrawal BEFORE DELETE ON "user"
      FOR EACH ROW EXECUTE FUNCTION pause_write('4');
    CREATE CONSTRAINT TRIGGER pause_committed_join AFTER INSERT ON trip_members DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('6');
    CREATE TRIGGER pause_join BEFORE INSERT ON trip_members
      FOR EACH ROW EXECUTE FUNCTION pause_write('1');
    CREATE CONSTRAINT TRIGGER pause_money AFTER INSERT ON budget_items DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('2');
    CREATE CONSTRAINT TRIGGER pause_item AFTER INSERT ON schedule_items DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION pause_write('3');
  `);
});
after(async () => {
  await query(`
    DROP TRIGGER pause_amount ON budget_items;
    DROP TRIGGER pause_personal ON trip_personal_budgets;
    DROP TRIGGER pause_currency ON trip_budgets;
    DROP TRIGGER pause_withdrawal ON "user";
    DROP TRIGGER pause_committed_join ON trip_members;
    DROP TRIGGER pause_join ON trip_members;
    DROP TRIGGER pause_money ON budget_items;
    DROP TRIGGER pause_item ON schedule_items;
    DROP FUNCTION pause_write();
  `);
  await Promise.all([control.end(), db.$client.end()]);
});

const settings = (currency) => ({
  currency,
  localCurrency: null,
  plannedRate: null,
  sharedTotal: null,
  mode: "shared",
});
const amounts = { estimate: { amount: 10000, currency: "KRW" }, actual: null };

async function fixture() {
  const owner = randomUUID(),
    member = randomUUID(),
    trip = randomUUID();
  for (const id of [owner, member]) {
    await query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)', [
      id,
      `${id}@example.invalid`,
    ]);
  }
  await query(
    "INSERT INTO trips(id,user_id,title,start_date,end_date) VALUES ($1,$2,'trip',current_date,current_date)",
    [trip, owner],
  );
  await query(
    "INSERT INTO trip_members(trip_id,user_id,role) VALUES ($1,$2,'editor')",
    [trip, member],
  );
  assert.equal(await upsertTripBudget(owner, trip, settings("KRW")), "ok");
  return { owner, member, trip };
}

// 첫 쓰기가 DB 안에서 기다릴 때 두 번째를 시작한다. 시간차를 추측하지 않고
// 실제 대기 중인 연결 수를 본다. 잠금이 빠진 옛 코드에서는 두 번째가 먼저 끝날 수도 있다.
async function waitForLocks(count, write) {
  let finished = false;
  const done = () => {
    finished = true;
  };
  write.then(done, done);
  const deadline = Date.now() + 3000;
  while (!finished) {
    const { rows } = await query(
      "SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted",
    );
    if (rows[0].n >= count) return;
    assert.ok(
      Date.now() < deadline,
      `대기 중인 연결 ${count}개를 확인하지 못함`,
    );
    await delay(10);
  }
  await write;
  assert.equal(count, 2, "첫 쓰기가 잠금을 기다리지 않음");
}

async function overlap(lock, first, second) {
  await query("BEGIN");
  const pending = [];
  try {
    await lock();
    for (const write of [first, second]) {
      const operation = write();
      pending.push(operation);
      await waitForLocks(pending.length, operation);
    }
  } finally {
    await query("ROLLBACK");
    await Promise.allSettled(pending);
  }
  return Promise.all(pending);
}

const holdMoney = () => query("SELECT pg_advisory_xact_lock(931, 2)");
const holdWithdrawal = () => query("SELECT pg_advisory_xact_lock(931, 4)");
const holdMembership = (trip) => () =>
  query("SELECT 1 FROM trip_members WHERE trip_id=$1 FOR UPDATE", [trip]);
for (const moneyFirst of [false, true]) {
  const order = moneyFirst ? "금액 먼저" : "변경 먼저";

  for (const remove of [false, true]) {
    const operation = remove ? "내보내기와 실제 금액" : "나가기와 예상 금액";
    test(`${operation} 저장 · ${order}`, async () => {
      const { trip, owner, member } = await fixture();
      const item = randomUUID();
      await query(
        "INSERT INTO schedule_items(id,trip_id,date,title,for_user_id) VALUES ($1,$2,current_date,'meal',$3)",
        [item, trip, member],
      );
      await query(
        "INSERT INTO schedule_item_people(schedule_item_id,user_id) VALUES ($1,$2)",
        [item, owner],
      );
      const save = () =>
        remove
          ? setScheduleItemActual(owner, trip, item, "mine", {
              ...amounts.estimate,
              paidOn: null,
              rate: null,
              rateSource: null,
            })
          : setScheduleItemAmounts(owner, trip, item, "mine", amounts);
      const leave = () =>
        remove ? removeMember(owner, trip, member) : leaveTrip(member, trip);

      const results = moneyFirst
        ? await overlap(holdMoney, save, leave)
        : await overlap(holdMembership(trip), leave, save);
      const {
        rows: [record],
      } = await query(
        "SELECT id FROM trips WHERE detached_from_trip_id=$1 AND user_id=$2",
        [trip, member],
      );
      assert.equal(await deleteTrip(member, record.id), true);
      const { rows } = await query(
        "SELECT schedule_item_id,title,estimate_amount::int,estimate_currency,actual_amount::int,actual_currency FROM budget_items WHERE trip_id=$1 AND owner_user_id=$2",
        [trip, owner],
      );
      assert.deepEqual(
        rows,
        moneyFirst
          ? [
              {
                schedule_item_id: null,
                title: "meal",
                estimate_amount: remove ? null : 10000,
                estimate_currency: remove ? null : "KRW",
                actual_amount: remove ? 10000 : null,
                actual_currency: remove ? "KRW" : null,
              },
            ]
          : [],
      );
      assert.deepEqual(results, [true, moneyFirst]);
    });
  }

  test(`예산 통화 변경과 일정 밖 지출 저장 · ${order}`, async () => {
    const { trip, owner, member } = await fixture();
    const save = () =>
      createExtraItem(member, trip, "shared", {
        title: "meal",
        date: null,
        ...amounts,
      });
    const change = () => upsertTripBudget(owner, trip, settings("USD"));
    const holdChange = () =>
      query("SELECT 1 FROM trip_budgets WHERE trip_id=$1 FOR UPDATE", [trip]);
    const [id, status] = moneyFirst
      ? await overlap(holdMoney, save, change)
      : (await overlap(holdChange, change, save)).reverse();
    const { rows } = await query(
      "SELECT currency,estimate_currency,estimate_amount::int AS amount FROM trip_budgets LEFT JOIN budget_items USING(trip_id) WHERE trip_id=$1",
      [trip],
    );
    assert.deepEqual(
      rows,
      moneyFirst
        ? [{ currency: "KRW", estimate_currency: "KRW", amount: 10000 }]
        : [{ currency: "USD", estimate_currency: null, amount: null }],
    );
    assert.equal(status, moneyFirst ? "locked" : "ok");
    assert.equal(id !== null, moneyFirst);
  });
}

// 구버전처럼 여행 잠금 없이, 문장 시작 시점의 예산으로 쓰기를 결정한다.
// 새 코드가 먼저여도 반대쪽이 구버전이면 여행 잠금만으로는 직렬화되지 않는다.
for (const legacySave of [true, false]) {
  for (const moneyFirst of [true, false]) {
    const legacy = legacySave ? "옛 지출 저장" : "옛 통화 변경";
    const order = moneyFirst ? "지출 먼저" : "변경 먼저";
    test(`버전 혼재 · ${legacy} · ${order}`, async () => {
      const { trip, member, owner } = await fixture();
      const save = async () => {
        if (!legacySave) {
          return !!(await createExtraItem(member, trip, "mine", {
            title: "meal",
            date: null,
            ...amounts,
          }));
        }
        try {
          const result = await db.$client.query(
            `INSERT INTO budget_items(trip_id, owner_user_id, title, estimate_amount, estimate_currency)
             SELECT trip_id, $2, 'meal', 10000, 'KRW' FROM trip_budgets
             WHERE trip_id=$1 AND currency='KRW'`,
            [trip, member],
          );
          return result.rowCount === 1;
        } catch (error) {
          if (
            error.code === "23514" &&
            error.constraint === "budget_items_trip_currency"
          )
            return false;
          throw error;
        }
      };
      const change = async () => {
        if (legacySave) return upsertTripBudget(owner, trip, settings("USD"));
        const result = await db.$client.query(
          `INSERT INTO trip_budgets(trip_id, currency)
           SELECT $1::uuid, 'USD' WHERE NOT EXISTS
             (SELECT 1 FROM budget_items WHERE trip_id=$1)
           ON CONFLICT (trip_id) DO UPDATE SET currency=EXCLUDED.currency
           RETURNING trip_id`,
          [trip],
        );
        return result.rowCount ? "ok" : "locked";
      };
      const holdChange = () => query("SELECT pg_advisory_xact_lock(931, 5)");
      const results = moneyFirst
        ? await overlap(holdMoney, save, change)
        : (await overlap(holdChange, change, save)).reverse();
      const { rows } = await query(
        "SELECT currency,estimate_currency FROM trip_budgets LEFT JOIN budget_items USING(trip_id) WHERE trip_id=$1",
        [trip],
      );
      assert.deepEqual(rows, [
        moneyFirst
          ? { currency: "KRW", estimate_currency: "KRW" }
          : { currency: "USD", estimate_currency: null },
      ]);
      assert.deepEqual(results, [moneyFirst, moneyFirst ? "locked" : "ok"]);
    });
  }
}

test("현지 통화 실제 지출은 보호하고 사용하지 않는 현지 통화는 바꿀 수 있다", async () => {
  const { trip, member, owner } = await fixture();
  const setLocal = (local) =>
    query(
      "UPDATE trip_budgets SET local_currency=$2, planned_rate=CASE WHEN $2::text IS NULL THEN NULL ELSE 10 END WHERE trip_id=$1",
      [trip, local],
    );
  assert.equal((await setLocal("JPY")).rowCount, 1);
  const id = await createExtraItem(member, trip, "mine", {
    title: "meal",
    date: null,
    ...amounts,
  });
  assert.ok(id);
  assert.equal((await setLocal("EUR")).rowCount, 1);
  await query(
    "UPDATE budget_items SET actual_currency='EUR',actual_amount=5 WHERE id=$1",
    [id],
  );
  assert.equal((await setLocal(null)).rowCount, 0);
  assert.equal((await setLocal("JPY")).rowCount, 0);
  await assert.rejects(
    query("UPDATE budget_items SET actual_currency='JPY' WHERE id=$1", [id]),
    { code: "23514", constraint: "budget_items_trip_currency" },
  );
  const { rows } = await query(
    "SELECT local_currency,actual_currency FROM trip_budgets JOIN budget_items USING(trip_id) WHERE trip_id=$1",
    [trip],
  );
  assert.deepEqual(rows, [{ local_currency: "EUR", actual_currency: "EUR" }]);
  assert.equal(await upsertTripBudget(owner, trip, settings("KRW")), "locked");
});

test("다른 여행으로 지출을 옮기다가 통화가 맞지 않으면 전체 이동을 취소한다", async () => {
  const { trip } = await fixture();
  const dest = await fixture();
  await query(
    "UPDATE trip_budgets SET local_currency='JPY',planned_rate=10 WHERE trip_id=$1",
    [trip],
  );
  await query(
    "INSERT INTO budget_items(trip_id,title,estimate_amount,estimate_currency) VALUES ($1,'a',1,'KRW'),($1,'b',2,'JPY')",
    [trip],
  );
  await assert.rejects(
    query("UPDATE budget_items SET trip_id=$2 WHERE trip_id=$1", [
      trip,
      dest.trip,
    ]),
    { code: "23514", constraint: "budget_items_trip_currency" },
  );
  assert.equal(
    (await query("SELECT id FROM budget_items WHERE trip_id=$1", [trip]))
      .rowCount,
    2,
  );
});

const holdJoin = () => query("SELECT pg_advisory_xact_lock(931, 1)");

const addBone = (user, trip) =>
  createBoneItem(
    user,
    trip,
    {
      title: "meal",
      date: "2026-12-29",
      time: null,
      place: null,
      memo: null,
    },
    null,
    null,
  );
const saveExtra = (user, trip) =>
  createExtraItem(user, trip, "mine", {
    ...amounts,
    title: "meal",
    date: null,
  });

async function detachedFixture() {
  const { owner, member, trip } = await fixture();
  const hash = randomUUID();
  assert.equal(await setInviteTokenHash(owner, trip, hash), true);
  assert.equal(await leaveTrip(member, trip), true);
  const {
    rows: [record],
  } = await query(
    "SELECT id FROM trips WHERE detached_from_trip_id=$1 AND user_id=$2",
    [trip, member],
  );
  return { owner, member, trip, hash, record: record.id };
}

// 구버전처럼 여행 행 잠금 없이 문장을 시작한다. 먼저 커밋한 데이터를
// FK 연쇄 삭제가 가져가려 하면 전체 작업을 취소하고 새 요청으로 다시 시도한다.
async function serializationFailure(sql, params) {
  try {
    await db.$client.query(sql, params);
    return false;
  } catch (error) {
    if (error.code !== "40001") throw error;
    return true;
  }
}
// 구버전은 지출을 넣거나 일정을 옮길 때 여행 행을 잠그지 않는다.
// 양쪽 쓰기 순서 모두에서 다른 여행의 일정을 가리키는 지출을 만들지 않아야 한다.
test("옛 지출 저장과 나가기가 겹치면 나가기를 재시도하고 지출을 남긴다", async () => {
  const { owner, member, trip } = await fixture();
  const item = await addBone(member, trip);
  assert.ok(await setScheduleItemPeople(member, trip, item, [owner]));
  const [save, left] = await overlap(
    holdMoney,
    () =>
      db.$client.query(
        "INSERT INTO budget_items(trip_id,schedule_item_id,owner_user_id,estimate_amount,estimate_currency) VALUES ($1,$2,$3,10000,'KRW')",
        [trip, item, owner],
      ),
    () => leaveTrip(member, trip),
  );
  assert.equal(save.rowCount, 1);
  assert.equal(left, true);
  const {
    rows: [record],
  } = await query(
    "SELECT id FROM trips WHERE detached_from_trip_id=$1 AND user_id=$2",
    [trip, member],
  );
  assert.equal(await deleteTrip(member, record.id), true);
  assert.deepEqual(
    (
      await query(
        "SELECT schedule_item_id,estimate_amount::int FROM budget_items WHERE trip_id=$1 AND owner_user_id=$2",
        [trip, owner],
      )
    ).rows,
    [{ schedule_item_id: null, estimate_amount: 10000 }],
  );
});

test("먼저 옮겨진 일정에 구버전이 원래 여행 지출을 붙이면 취소한다", async () => {
  const { owner, member, trip } = await fixture();
  const item = await addBone(member, trip);
  assert.ok(await setScheduleItemPeople(member, trip, item, [owner]));
  assert.equal(await leaveTrip(member, trip), true);
  assert.equal(
    await serializationFailure(
      "INSERT INTO budget_items(trip_id,schedule_item_id,owner_user_id,estimate_amount,estimate_currency) VALUES ($1,$2,$3,10000,'KRW')",
      [trip, item, owner],
    ),
    true,
  );
});

test("옛 탈퇴 문장이 뒤늦게 참여한 사람의 여행을 지우지 않는다", async () => {
  const { owner, member, trip, hash } = await detachedFixture();
  const [joined, rejected] = await overlap(
    () => query("SELECT pg_advisory_xact_lock(931,6)"),
    () => joinTrip(member, hash),
    () => serializationFailure('DELETE FROM "user" WHERE id=$1', [owner]),
  );
  assert.equal(joined.tripId, trip);
  assert.equal(rejected, true);
  assert.equal(await deleteUserAccount(owner), true);
  assert.equal(
    (await query("SELECT user_id FROM trips WHERE id=$1", [trip])).rows[0]
      ?.user_id,
    member,
  );
});

for (const money of [true, false]) {
  test(`옛 재참여의 기록 삭제와 새 ${money ? "지출" : "개인 일정"} 저장`, async () => {
    const { member, record, hash, trip } = await detachedFixture();
    const [id, rejected] = await overlap(
      money ? holdMoney : () => query("SELECT pg_advisory_xact_lock(931,3)"),
      () => (money ? saveExtra(member, record) : addBone(member, record)),
      () => serializationFailure("DELETE FROM trips WHERE id=$1", [record]),
    );
    assert.ok(id);
    assert.equal(rejected, true);
    assert.equal((await joinTrip(member, hash)).reattachedRecordId, record);
    const table = money ? "budget_items" : "schedule_items";
    assert.equal(
      (await query(`SELECT trip_id FROM ${table} WHERE id=$1`, [id])).rows[0]
        ?.trip_id,
      trip,
    );
  });
}
test("옛 탈퇴의 연쇄 삭제가 다른 사람의 새 지출을 지우지 않는다", async () => {
  const { owner, member, trip } = await fixture();
  const item = await addBone(member, trip);
  await query(
    "INSERT INTO schedule_item_people(schedule_item_id,user_id) VALUES ($1,$2)",
    [item, owner],
  );
  const result = await overlap(
    holdMoney,
    () => setScheduleItemAmounts(owner, trip, item, "mine", amounts),
    () => serializationFailure('DELETE FROM "user" WHERE id=$1', [member]),
  );
  assert.deepEqual(result, [true, true]);
  assert.equal(await deleteUserAccount(member), true);
  assert.equal(
    (
      await query(
        "SELECT id FROM budget_items WHERE trip_id=$1 AND schedule_item_id IS NULL AND owner_user_id=$2",
        [trip, owner],
      )
    ).rowCount,
    1,
  );
});

test("옛 탈퇴가 나간 멤버에게 소유권을 넘기지 않는다", async () => {
  const { trip, owner, member } = await fixture();
  const [left, rejected] = await overlap(
    holdMembership(trip),
    () => leaveTrip(member, trip),
    () =>
      serializationFailure(
        `WITH heir AS MATERIALIZED (
    SELECT user_id FROM trip_members WHERE trip_id=$1 LIMIT 1
   ), removed AS (DELETE FROM trip_members WHERE trip_id=$1 AND user_id=(SELECT user_id FROM heir))
   UPDATE trips SET user_id=(SELECT user_id FROM heir) WHERE id=$1 AND user_id=$2`,
        [trip, owner],
      ),
  );
  assert.equal(left, true);
  assert.equal(rejected, true);
  assert.equal(
    (await query("SELECT user_id FROM trips WHERE id=$1", [trip])).rows[0]
      .user_id,
    owner,
  );
});

test("옛 재참여가 기록에 처음 저장한 내 예산을 지우지 않는다", async () => {
  const { trip, member, record, hash } = await detachedFixture();
  const results = await overlap(
    () => query("SELECT pg_advisory_xact_lock(931,7)"),
    () => setPersonalBudget(member, record, 12500, "KRW"),
    () => serializationFailure("DELETE FROM trips WHERE id=$1", [record]),
  );
  assert.deepEqual(results, ["ok", true]);
  assert.equal((await joinTrip(member, hash)).reattachedRecordId, record);
  assert.equal(
    (
      await query(
        "SELECT total_amount::int AS amount FROM trip_personal_budgets WHERE trip_id=$1 AND user_id=$2",
        [trip, member],
      )
    ).rows[0]?.amount,
    12500,
  );
});

test("옛 여행 삭제가 동행의 새 지출을 지우지 않는다", async () => {
  const { trip, member, owner } = await fixture();
  const [id, rejected] = await overlap(
    holdMoney,
    () => saveExtra(member, trip),
    () => serializationFailure("DELETE FROM trips WHERE id=$1", [trip]),
  );
  assert.equal(rejected, true);
  assert.equal(await deleteTrip(owner, trip), true);
  assert.equal(
    (
      await query(
        "SELECT b.id FROM budget_items b JOIN trips t ON b.trip_id=t.id WHERE b.id=$1 AND t.user_id=$2 AND t.detached_at IS NOT NULL",
        [id, member],
      )
    ).rowCount,
    1,
  );
});

test("옛 일정 삭제가 동행의 새 지출을 지우지 않는다", async () => {
  const { trip, member, owner } = await fixture();
  const item = randomUUID();
  await query(
    "INSERT INTO schedule_items(id,trip_id,title,date) VALUES ($1,$2,'meal',current_date)",
    [item, trip],
  );
  const result = await overlap(
    holdMoney,
    () => setScheduleItemAmounts(member, trip, item, "mine", amounts),
    () =>
      serializationFailure("DELETE FROM schedule_items WHERE id=$1", [item]),
  );
  assert.deepEqual(result, [true, true]);
  assert.equal(await deleteScheduleItem(owner, trip, item), true);
  assert.equal(
    (
      await query(
        "SELECT id FROM budget_items WHERE trip_id=$1 AND schedule_item_id IS NULL AND owner_user_id=$2",
        [trip, member],
      )
    ).rowCount,
    1,
  );
});

for (const old of [true, false])
  test(`실제만 비울 때 먼저 저장한 예상액 유지 · ${old ? "구버전" : "수정본"}`, async () => {
    const { trip, owner } = await fixture();
    const item = randomUUID();
    await query(
      "INSERT INTO schedule_items(id,trip_id,title,date) VALUES ($1,$2,'meal',current_date)",
      [item, trip],
    );
    const actual = {
      amount: 5000,
      currency: "KRW",
      paidOn: null,
      rate: null,
      rateSource: null,
    };
    assert.ok(await setScheduleItemActual(owner, trip, item, "mine", actual));
    const result = await overlap(
      () => query("SELECT pg_advisory_xact_lock(931,8)"),
      () =>
        setScheduleItemAmounts(owner, trip, item, "mine", {
          ...amounts,
          actual,
        }),
      () =>
        old
          ? serializationFailure(
              `WITH target AS MATERIALIZED (
      SELECT id,estimate_amount FROM budget_items WHERE schedule_item_id=$1
    ) DELETE FROM budget_items WHERE id IN (SELECT id FROM target WHERE estimate_amount IS NULL)`,
              [item],
            )
          : setScheduleItemActual(owner, trip, item, "mine", null),
    );
    assert.deepEqual(result, [true, true]);
    if (old)
      assert.ok(await setScheduleItemActual(owner, trip, item, "mine", null));
    assert.deepEqual(
      (
        await query(
          "SELECT estimate_amount::int,actual_amount FROM budget_items WHERE schedule_item_id=$1",
          [item],
        )
      ).rows,
      [{ estimate_amount: 10000, actual_amount: null }],
    );
  });

test("선택한 승계자가 먼저 나가면 탈퇴자의 여행은 남은 멤버에게 넘어간다", async () => {
  const { owner, member, trip } = await fixture();
  const other = randomUUID();
  await query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)', [
    other,
    `${other}@example.invalid`,
  ]);
  await query(
    "INSERT INTO trip_members(trip_id,user_id,role) VALUES ($1,$2,'viewer')",
    [trip, other],
  );
  const results = await overlap(
    holdMembership(trip),
    () => leaveTrip(member, trip),
    () => deleteUserAccount(owner, [{ tripId: trip, userId: member }]),
  );
  assert.deepEqual(results, [true, true]);
  const { rows } = await query("SELECT user_id FROM trips WHERE id=$1", [trip]);
  assert.deepEqual(rows, [{ user_id: other }]);
});

test("회원 탈퇴에 앞서 저장된 타인의 지출은 일정 밖에 남는다", async () => {
  const { owner, member, trip } = await fixture();
  const item = await addBone(member, trip);
  await query(
    "INSERT INTO schedule_item_people(schedule_item_id,user_id) VALUES ($1,$2)",
    [item, owner],
  );
  const results = await overlap(
    holdMoney,
    () => setScheduleItemAmounts(owner, trip, item, "mine", amounts),
    () => deleteUserAccount(member),
  );
  assert.deepEqual(results, [true, true]);
  const { rows } = await query(
    "SELECT schedule_item_id,title,estimate_amount::int FROM budget_items WHERE trip_id=$1 AND owner_user_id=$2",
    [trip, owner],
  );
  assert.deepEqual(rows, [
    { schedule_item_id: null, title: "meal", estimate_amount: 10000 },
  ]);
});

test("혼자 남은 주인이 탈퇴하기 전 재참여한 사람에게 여행을 넘긴다", async () => {
  const { owner, member, trip, hash, record } = await detachedFixture();
  const [joined, deleted] = await overlap(
    holdJoin,
    () => joinTrip(member, hash),
    () => deleteUserAccount(owner),
  );
  assert.equal(deleted, true);
  assert.deepEqual(joined, { tripId: trip, reattachedRecordId: record });
  const { rows } = await query("SELECT user_id FROM trips WHERE id=$1", [trip]);
  assert.deepEqual(rows, [{ user_id: member }]);
});

for (const joinFirst of [true, false]) {
  const order = joinFirst ? "재참여 먼저" : "쓰기 먼저";
  for (const money of [true, false]) {
    test(`재참여와 기록의 ${money ? "지출" : "개인 일정"} 저장 · ${order}`, async () => {
      const { member, trip, hash, record } = await detachedFixture();
      const join = () => joinTrip(member, hash);
      const save = () =>
        money ? saveExtra(member, record) : addBone(member, record);
      const holdSave = money
        ? holdMoney
        : () => query("SELECT pg_advisory_xact_lock(931, 3)");
      const [joined, id] = joinFirst
        ? await overlap(holdJoin, join, save)
        : (await overlap(holdSave, save, join)).reverse();
      assert.deepEqual(joined, { tripId: trip, reattachedRecordId: record });
      const { rows } = await query(
        money
          ? "SELECT id FROM budget_items WHERE trip_id=$1 AND owner_user_id=$2 AND estimate_amount=10000"
          : "SELECT id FROM schedule_items WHERE trip_id=$1 AND for_user_id=$2 AND title='meal'",
        [trip, member],
      );
      assert.deepEqual(rows, joinFirst ? [] : [{ id }]);
      assert.equal(id !== null, !joinFirst);
    });
  }
  test(`재참여와 원래 여행 통화 변경 · ${order}`, async () => {
    const { owner, member, trip, hash, record } = await detachedFixture();
    const id = await saveExtra(member, record);
    assert.ok(id);
    const change = () => upsertTripBudget(owner, trip, settings("USD"));
    const join = () => joinTrip(member, hash);
    const holdChange = () =>
      query("SELECT 1 FROM trip_budgets WHERE trip_id=$1 FOR UPDATE", [trip]);
    const [joined, status] = joinFirst
      ? await overlap(holdJoin, join, change)
      : (await overlap(holdChange, change, join)).reverse();
    const { rows } = await query(
      "SELECT trip_id,currency,estimate_currency FROM budget_items b JOIN trip_budgets USING(trip_id) WHERE b.id=$1",
      [id],
    );
    assert.deepEqual(rows, [
      {
        trip_id: joinFirst ? trip : record,
        currency: "KRW",
        estimate_currency: "KRW",
      },
    ]);
    assert.deepEqual(joined, {
      tripId: trip,
      reattachedRecordId: joinFirst ? record : null,
    });
    assert.equal(status, joinFirst ? "locked" : "ok");
  });
}

test("탈퇴로 이미 주인이 된 사람의 나가기는 거절한다", async () => {
  const { owner, member, trip } = await fixture();
  const results = await overlap(
    holdWithdrawal,
    () => deleteUserAccount(owner),
    () => leaveTrip(member, trip),
  );
  assert.deepEqual(results, [true, false]);
  const { rows } = await query("SELECT id FROM trips WHERE user_id=$1", [
    member,
  ]);
  assert.deepEqual(rows, [{ id: trip }]);
});

test("탈퇴가 먼저면 사라진 개인 일정에 타인의 지출을 저장하지 않는다", async () => {
  const { owner, member, trip } = await fixture();
  const item = await addBone(member, trip);
  await query(
    "INSERT INTO schedule_item_people(schedule_item_id,user_id) VALUES ($1,$2)",
    [item, owner],
  );
  const results = await overlap(
    holdWithdrawal,
    () => deleteUserAccount(member),
    () => setScheduleItemAmounts(owner, trip, item, "mine", amounts),
  );
  assert.deepEqual(results, [true, false]);
  assert.equal(
    (await query("SELECT 1 FROM budget_items WHERE trip_id=$1", [trip]))
      .rowCount,
    0,
  );
});

test("혼자 남은 주인이 먼저 탈퇴하면 재참여를 거절하고 개인 기록을 남긴다", async () => {
  const { owner, member, hash, record } = await detachedFixture();
  const id = await saveExtra(member, record);
  const results = await overlap(
    holdWithdrawal,
    () => deleteUserAccount(owner),
    () => joinTrip(member, hash),
  );
  assert.deepEqual(results, [true, null]);
  const { rows } = await query(
    "SELECT trip_id FROM budget_items WHERE id=$1 AND owner_user_id=$2",
    [id, member],
  );
  assert.deepEqual(rows, [{ trip_id: record }]);
});

test("같은 계정에서 탈퇴가 먼저면 재참여할 수 없다", async () => {
  const { member, hash } = await detachedFixture();
  const results = await overlap(
    holdWithdrawal,
    () => deleteUserAccount(member),
    () => joinTrip(member, hash),
  );
  assert.deepEqual(results, [true, null]);
  assert.equal(await deleteUserAccount(member), false);
});

for (const self of [true, false]) {
  for (const moneyFirst of [true, false]) {
    test(`개인 일정 ${self ? "스스로 빠지기" : "동행 제외"} · ${moneyFirst ? "지출 먼저" : "제외 먼저"}`, async () => {
      const { owner, member, trip } = await fixture();
      const item = await addBone(member, trip);
      assert.equal(
        await setScheduleItemPeople(member, trip, item, [owner]),
        true,
      );
      const save = () =>
        setScheduleItemAmounts(owner, trip, item, "mine", amounts);
      const remove = () =>
        self
          ? leaveScheduleItem(owner, trip, item)
          : setScheduleItemPeople(member, trip, item, []);
      const holdPerson = () =>
        query(
          "SELECT 1 FROM schedule_item_people WHERE schedule_item_id=$1 FOR UPDATE",
          [item],
        );
      const results = moneyFirst
        ? await overlap(holdMoney, save, remove)
        : await overlap(holdPerson, remove, save);
      const { rows } = await query(
        "SELECT schedule_item_id,title,estimate_amount::int FROM budget_items WHERE trip_id=$1 AND owner_user_id=$2",
        [trip, owner],
      );
      assert.deepEqual(
        rows,
        moneyFirst
          ? [{ schedule_item_id: null, title: "meal", estimate_amount: 10000 }]
          : [],
      );
      assert.deepEqual(results, [true, moneyFirst]);
      assert.equal(
        (
          await query(
            "SELECT 1 FROM schedule_item_people WHERE schedule_item_id=$1",
            [item],
          )
        ).rowCount,
        0,
      );
    });
  }
}

test("여행 행 잠금은 5초 안팎에 중단되고 연결 재사용 시 대기 설정이 남지 않는다", async () => {
  const { owner, trip } = await fixture();
  await query("BEGIN");
  try {
    await query("SELECT id FROM trips WHERE id=$1 FOR UPDATE", [trip]);
    // 잠금 제한이 사라진 회귀도 시험 전체를 무한 대기시키지 않는다.
    const release = setTimeout(() => void query("ROLLBACK"), 10000);
    try {
      const started = performance.now();
      await assert.rejects(
        upsertTripBudget(owner, trip, settings("USD")),
        (e) => e.cause?.code === "55P03",
      );
      assert.ok(performance.now() - started >= 4800);
    } finally {
      clearTimeout(release);
    }
  } finally {
    await query("ROLLBACK");
  }
  assert.equal(await upsertTripBudget(owner, trip, settings("USD")), "ok");
  const checks = await Promise.all([
    db.$client.query("SHOW lock_timeout"),
    db.$client.query("SHOW lock_timeout"),
  ]);
  for (const check of checks) assert.equal(check.rows[0].lock_timeout, "0");
});

test("동시 요청 256개가 같은 여행에 저장한 개인 예산을 사용자별로 보존한다", async () => {
  const { trip } = await fixture();
  const users = Array.from({ length: 256 }, () => randomUUID());
  await query(
    `INSERT INTO "user"(id,name,email)
     SELECT id,'viewer',id||'@example.invalid' FROM unnest($1::text[]) AS u(id)`,
    [users],
  );
  await query(
    "INSERT INTO trip_members(trip_id,user_id) SELECT $1,id FROM unnest($2::text[]) AS u(id)",
    [trip, users],
  );
  const results = await Promise.all(
    users.map((user, i) => setPersonalBudget(user, trip, i + 1, "KRW")),
  );
  assert.deepEqual(
    results,
    users.map(() => "ok"),
  );
  const { rows } = await query(
    `SELECT user_id, total_amount::int AS amount, currency
     FROM trip_personal_budgets WHERE trip_id=$1 ORDER BY total_amount`,
    [trip],
  );
  assert.deepEqual(
    rows,
    users.map((user_id, i) => ({ user_id, amount: i + 1, currency: "KRW" })),
  );
});

test("예산 저장 시 여행·역할·지출 쪽과 금액은 요청마다 확인한다", async () => {
  const { owner, member, trip } = await fixture();
  const other = await fixture();
  const item = randomUUID();
  await query(
    "INSERT INTO schedule_items(id,trip_id,title,date) VALUES ($1,$2,'meal',current_date)",
    [item, trip],
  );
  const actual = (amount) => ({
    amount,
    currency: "KRW",
    paidOn: null,
    rate: null,
    rateSource: null,
  });
  for (const side of ["mine", "shared"]) {
    const amount = side === "mine" ? 111 : 222;
    assert.equal(
      await setScheduleItemAmounts(member, trip, item, side, {
        estimate: { amount, currency: "KRW" },
        actual: null,
      }),
      true,
    );
    assert.equal(
      await setScheduleItemActual(member, trip, item, side, actual(amount + 1)),
      true,
    );
  }
  await query(
    "UPDATE trip_members SET role='viewer' WHERE trip_id=$1 AND user_id=$2",
    [trip, member],
  );
  assert.equal(
    await setScheduleItemActual(member, trip, item, "shared", actual(999)),
    false,
  );
  assert.equal(
    await setScheduleItemAmounts(member, trip, item, "shared", amounts),
    false,
  );
  assert.equal(
    await upsertTripBudget(member, trip, settings("USD")),
    "missing",
  );
  assert.equal(
    await setPersonalBudget(member, other.trip, 999, "KRW"),
    "missing",
  );
  assert.equal(
    await setPersonalBudget(member, trip, 999, "USD"),
    "currency-changed",
  );
  assert.equal(
    await setScheduleItemActual(
      other.owner,
      other.trip,
      item,
      "mine",
      actual(999),
    ),
    false,
  );
  assert.equal(
    await setScheduleItemActual(owner, trip, item, "shared", actual(333)),
    true,
  );
  assert.deepEqual(
    (
      await query(
        `SELECT owner_user_id,estimate_amount::int,actual_amount::int FROM budget_items
     WHERE schedule_item_id=$1 ORDER BY estimate_amount`,
        [item],
      )
    ).rows,
    [
      { owner_user_id: member, estimate_amount: 111, actual_amount: 112 },
      { owner_user_id: null, estimate_amount: 222, actual_amount: 333 },
    ],
  );
});

test("같은 여행의 서로 다른 개인 예산은 두 연결에서 동시에 커밋 직전까지 진행한다", async () => {
  const { owner, member, trip } = await fixture();
  const pending = [];
  await query("BEGIN");
  try {
    await query("SELECT pg_advisory_xact_lock(931, 7)");
    for (const id of [owner, member]) {
      const save = setPersonalBudget(id, trip, id === owner ? 111 : 222, "KRW");
      pending.push(save);
      await waitForLocks(pending.length, save);
    }
    const { rows } = await query(
      "SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE locktype='advisory' AND classid=931 AND objid=7 AND NOT granted",
    );
    assert.equal(rows[0].n, 2, "다른 회원의 개인 예산이 여행 잠금에 막힘");
  } finally {
    await query("ROLLBACK");
    await Promise.allSettled(pending);
  }
  assert.deepEqual(await Promise.all(pending), ["ok", "ok"]);
  const { rows } = await query(
    "SELECT user_id, total_amount::int AS amount FROM trip_personal_budgets WHERE trip_id=$1 ORDER BY total_amount",
    [trip],
  );
  assert.deepEqual(rows, [
    { user_id: owner, amount: 111 },
    { user_id: member, amount: 222 },
  ]);
});

test("모든 동시성 시험 후 여행·일정·지출 무결성 검사", async () => {
  const results = await query(
    readFileSync("scripts/check-trip-integrity.sql", "utf8"),
  );
  const { rows } = results.find((r) => r.command === "SELECT");
  assert.equal(rows.length, 1);
  assert.equal(Object.keys(rows[0]).length, 11);
  for (const [check, count] of Object.entries(rows[0])) {
    assert.equal(Number(count), 0, check);
  }
});
