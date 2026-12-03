const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'budget_test_jwt_secret';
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
      title: 'Budget Trip',
      destination: 'Tokyo, Japan',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      currency: 'JPY',
      budget: 500
    });
    const TRIP = tripRes.json.data._id;

    const tripDoc = store.trips.find((t) => toStr(t._id) === TRIP);
    tripDoc.collaborators = [
      { userId: store.users.find((u) => u.email === 'editor@test.com')._id, role: 'editor' },
      { userId: store.users.find((u) => u.email === 'viewer@test.com')._id, role: 'viewer' }
    ];

    // 1. Auth & IDOR checks
    check('No token -> 401', (await req(API, 'GET', `/trips/${TRIP}/budget`)).status === 401);
    check('Stranger -> 403', (await req(API, 'GET', `/trips/${TRIP}/budget`, STRANGER)).status === 403);
    check('Malformed trip id -> 400', (await req(API, 'GET', '/trips/bad-id/budget', OWNER)).status === 400);
    check('Nonexistent trip -> 404', (await req(API, 'GET', '/trips/000000000000000000000000/budget', OWNER)).status === 404);

    // 2. Empty trip budget -> total 0, remaining = budget, all 8 categories 0
    const emptyRes = await req(API, 'GET', `/trips/${TRIP}/budget`, VIEWER);
    check('Viewer can GET empty budget -> 200', emptyRes.status === 200);
    check(
      'Empty trip totals are zeroed cleanly',
      emptyRes.json.data.currency === 'JPY' &&
        emptyRes.json.data.budget === 500 &&
        emptyRes.json.data.total === 0 &&
        emptyRes.json.data.remaining === 500 &&
        emptyRes.json.data.overBudget === 0 &&
        emptyRes.json.data.byCategory.length === 0 &&
        emptyRes.json.data.categories.length === 8
    );

    // 3. Add activities across categories and verify aggregation totals
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title: 'Hotel A', category: 'hotel', cost: 200, dayNumber: 1 });
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title: 'Ramen', category: 'food', cost: 40, dayNumber: 1 });
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title: 'Sushi', category: 'food', cost: 60, dayNumber: 2 });
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title: 'Shrine', category: 'sightseeing', cost: 50, dayNumber: 2 });

    let aggregateCalled = false;
    const origAggregate = Activity.aggregate;
    Activity.aggregate = async (pipeline) => {
      aggregateCalled = true;
      return origAggregate(pipeline);
    };

    const filledRes = await req(API, 'GET', `/trips/${TRIP}/budget`, EDITOR);
    Activity.aggregate = origAggregate;

    check('Used Activity.aggregate pipeline', aggregateCalled);
    check('Editor can GET budget -> 200', filledRes.status === 200);
    const b = filledRes.json.data;
    const foodRow = b.byCategory.find((c) => c.category === 'food');
    const hotelRow = b.byCategory.find((c) => c.category === 'hotel');
    check(
      'Aggregated totals and remaining match (350 planned / 500 budget / 150 remaining)',
      b.total === 350 &&
        b.budget === 500 &&
        b.remaining === 150 &&
        b.overBudget === 0 &&
        b.percentUsed === 70 &&
        foodRow?.total === 100 &&
        foodRow?.count === 2 &&
        hotelRow?.total === 200
    );

    // 4. Over-budget trip
    await req(API, 'POST', `/trips/${TRIP}/activities`, OWNER, { title: 'Flight', category: 'flight', cost: 300, dayNumber: 1 });
    const overRes = await req(API, 'GET', `/trips/${TRIP}/budget`, OWNER);
    const ob = overRes.json.data;
    check(
      'Over-budget calculations (650 planned / 500 budget / -150 remaining / 150 overBudget)',
      ob.total === 650 && ob.remaining === -150 && ob.overBudget === 150 && ob.percentUsed === 130
    );

    console.log(`budget.test.js: ${passed} assertions passed`);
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
