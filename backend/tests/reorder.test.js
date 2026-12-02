const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'reorder_test_jwt_secret';
process.env.JWT_EXPIRY = '1d';
process.env.CLIENT_URL = 'https://wanderplan.example.com';
process.env.NODE_ENV = 'test';
process.env.PORT = '0';

const { store, toStr } = createInMemoryStore();
const Activity = require(path.resolve(__dirname, '../src/models/Activity'));
const app = require(path.resolve(__dirname, '../server'));

(async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const API = `http://127.0.0.1:${server.address().port}/api`;
  let passed = 0;

  const check = (name, cond, detail = '') => {
    if (!cond) throw new Error(`FAILED: ${name} (${detail})`);
    passed += 1;
  };

  try {
    for (const n of ['owner', 'editor', 'viewer', 'stranger']) {
      await req(API, 'POST', '/auth/register', null, {
        name: n,
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
    }

    const login = async (n) => {
      const r = await req(API, 'POST', '/auth/login', null, {
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      return r.json.token;
    };

    const OWNER = await login('owner');
    const EDITOR = await login('editor');
    const VIEWER = await login('viewer');
    const STRANGER = await login('stranger');

    const tripRes = await req(API, 'POST', '/trips', OWNER, {
      title: 'Reorder Trip',
      destination: 'Tokyo, Japan',
      startDate: '2026-12-10',
      endDate: '2026-12-12', // 3 days
      currency: 'USD',
      budget: 1000
    });
    const TRIP = tripRes.json.data._id;

    const tripDoc = store.trips.find((t) => toStr(t._id) === TRIP);
    tripDoc.collaborators = [
      { userId: store.users.find((u) => u.email === 'editor@test.com')._id, role: 'editor' },
      { userId: store.users.find((u) => u.email === 'viewer@test.com')._id, role: 'viewer' }
    ];

    const add = async (title, dayNumber) => {
      const r = await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title, dayNumber });
      return r.json.data;
    };

    const d1a = await add('D1-A', 1);
    const d1b = await add('D1-B', 1);
    const d1c = await add('D1-C', 1);
    const d2a = await add('D2-A', 2);
    const d2b = await add('D2-B', 2);

    // Stranger's trip/activity for cross-trip check
    const otherTrip = (await req(API, 'POST', '/trips', STRANGER, {
      title: 'Other',
      destination: 'Rome',
      startDate: '2026-12-10',
      endDate: '2026-12-11'
    })).json.data._id;
    const otherAct = (await req(API, 'POST', `/trips/${otherTrip}/activities`, STRANGER, {
      title: 'OtherAct',
      dayNumber: 1
    })).json.data._id;

    // 1. RBAC & validation checks
    check('Viewer cannot reorder -> 403',
      (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, VIEWER, { activityId: d1c._id, targetDay: 1, newPosition: 0 })).status === 403
    );
    check('Stranger cannot reorder -> 403',
      (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, STRANGER, { activityId: d1c._id, targetDay: 1, newPosition: 0 })).status === 403
    );
    check('Cross-trip activity -> 404',
      (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, EDITOR, { activityId: otherAct, targetDay: 1, newPosition: 0 })).status === 404
    );
    check('targetDay > totalDays -> 400',
      (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, EDITOR, { activityId: d1a._id, targetDay: 10, newPosition: 0 })).status === 400
    );
    check('newPosition < 0 -> 400',
      (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, EDITOR, { activityId: d1a._id, targetDay: 1, newPosition: -1 })).status === 400
    );

    // 2. Same-day reorder: move D1-C (index 2) to position 0
    const sameDayRes = await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, EDITOR, {
      activityId: d1c._id,
      targetDay: 1,
      newPosition: 0
    });
    check('Same-day reorder -> 200', sameDayRes.status === 200);
    const d1AfterSame = sameDayRes.json.data.filter((a) => a.dayNumber === 1);
    check(
      'Day 1 order is [D1-C, D1-A, D1-B] with contiguous orders [0,1,2]',
      d1AfterSame.map((a) => `${a.title}:${a.order}`).join(',') === 'D1-C:0,D1-A:1,D1-B:2',
      d1AfterSame.map((a) => `${a.title}:${a.order}`).join(',')
    );

    // 3. Cross-day move: move D1-A (index 1 in Day 1) to Day 2 at position 1
    const crossDayRes = await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, EDITOR, {
      activityId: d1a._id,
      targetDay: 2,
      newPosition: 1
    });
    check('Cross-day reorder -> 200', crossDayRes.status === 200);
    const d1AfterCross = crossDayRes.json.data.filter((a) => a.dayNumber === 1);
    const d2AfterCross = crossDayRes.json.data.filter((a) => a.dayNumber === 2);
    check(
      'Source Day 1 renumbered [D1-C:0, D1-B:1]',
      d1AfterCross.map((a) => `${a.title}:${a.order}`).join(',') === 'D1-C:0,D1-B:1',
      d1AfterCross.map((a) => `${a.title}:${a.order}`).join(',')
    );
    check(
      'Target Day 2 renumbered [D2-A:0, D1-A:1, D2-B:2]',
      d2AfterCross.map((a) => `${a.title}:${a.order}`).join(',') === 'D2-A:0,D1-A:1,D2-B:2',
      d2AfterCross.map((a) => `${a.title}:${a.order}`).join(',')
    );

    // 4. Move to empty Day 3 without newPosition -> Day 3 order 0
    const emptyDayRes = await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, OWNER, {
      activityId: d2b._id,
      targetDay: 3
    });
    check('Move to empty Day 3 -> 200', emptyDayRes.status === 200);
    const d3After = emptyDayRes.json.data.filter((a) => a.dayNumber === 3);
    const d2AfterEmpty = emptyDayRes.json.data.filter((a) => a.dayNumber === 2);
    check('Day 3 has D2-B:0', d3After.map((a) => `${a.title}:${a.order}`).join(',') === 'D2-B:0');
    check('Day 2 renumbered [D2-A:0, D1-A:1]', d2AfterEmpty.map((a) => `${a.title}:${a.order}`).join(',') === 'D2-A:0,D1-A:1');

    // 5. Verify persistence via GET /api/trips/:id
    const getTripRes = await req(API, 'GET', `/trips/${TRIP}`, VIEWER);
    check(
      'GET /api/trips/:id returns persisted contiguous orders',
      getTripRes.status === 200 &&
        getTripRes.json.activities
          .map((a) => `${a.dayNumber}:${a.title}:${a.order}`)
          .join('|') === '1:D1-C:0|1:D1-B:1|2:D2-A:0|2:D1-A:1|3:D2-B:0'
    );

    // 6. Verify bulkWrite failure returns 500 and leaves DB unchanged
    const origBulkWrite = Activity.bulkWrite;
    Activity.bulkWrite = async () => {
      throw new Error('Simulated bulkWrite failure');
    };
    const failRes = await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, OWNER, {
      activityId: d1c._id,
      targetDay: 2,
      newPosition: 0
    });
    Activity.bulkWrite = origBulkWrite;
    check('bulkWrite failure -> 500', failRes.status === 500);
    const afterFailGet = await req(API, 'GET', `/trips/${TRIP}`, OWNER);
    check(
      'DB unchanged after bulkWrite failure',
      afterFailGet.json.activities
        .map((a) => `${a.dayNumber}:${a.title}:${a.order}`)
        .join('|') === '1:D1-C:0|1:D1-B:1|2:D2-A:0|2:D1-A:1|3:D2-B:0'
    );

    console.log(`reorder.test.js: ${passed} assertions passed`);
    server.close();
    process.exit(0);
  } catch (err) {
    server.close();
    throw err;
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
