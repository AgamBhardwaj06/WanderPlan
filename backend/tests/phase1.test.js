const assert = require('assert');
const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'phase1_test_jwt_secret';
process.env.JWT_EXPIRY = '1d';
process.env.CLIENT_URL = 'https://wanderplan.example.com';
process.env.NODE_ENV = 'test';
process.env.PORT = '0';

const { store, toStr } = createInMemoryStore();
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
    for (const n of ['alice', 'bob', 'carol', 'dave']) {
      const r = await req(API, 'POST', '/auth/register', null, {
        name: n,
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      check(`Register ${n}`, r.status === 201, `got ${r.status}`);
    }

    const login = async (n) => {
      const r = await req(API, 'POST', '/auth/login', null, {
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      assert.strictEqual(r.status, 200);
      return r.json.token;
    };

    const ALICE = await login('alice');
    const BOB = await login('bob');
    const CAROL = await login('carol');
    const DAVE = await login('dave');

    const bobUser = store.users.find((u) => u.email === 'bob@test.com');
    const carolUser = store.users.find((u) => u.email === 'carol@test.com');

    const tripRes = await req(API, 'POST', '/trips', ALICE, {
      title: 'Test',
      destination: 'Paris',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      currency: 'USD',
      budget: 1000
    });
    check('Alice creates trip', tripRes.status === 201, `got ${tripRes.status}`);
    const TRIP = tripRes.json.data._id;

    const tripDoc = store.trips.find((t) => toStr(t._id) === TRIP);
    tripDoc.collaborators = [
      { userId: bobUser._id, role: 'editor' },
      { userId: carolUser._id, role: 'viewer' }
    ];

    const actRes = await req(API, 'POST', `/trips/${TRIP}/activities`, ALICE, {
      title: 'Louvre',
      dayNumber: 1,
      category: 'sightseeing',
      cost: 20
    });
    check('Alice creates activity', actRes.status === 201);
    const ACT = actRes.json.data._id;

    const packRes = await req(API, 'POST', `/trips/${TRIP}/packing`, ALICE, { label: 'Passport' });
    check('Alice creates packing item', packRes.status === 201);
    const PACK = packRes.json.data._id;

    const otherTripRes = await req(API, 'POST', '/trips', DAVE, {
      title: 'Dave Trip',
      destination: 'Rome',
      startDate: '2026-12-10',
      endDate: '2026-12-12'
    });
    const OTHER_TRIP = otherTripRes.json.data._id;
    const otherActRes = await req(API, 'POST', `/trips/${OTHER_TRIP}/activities`, DAVE, {
      title: 'Colosseum',
      dayNumber: 1
    });
    const OTHER_ACT = otherActRes.json.data._id;

    // 1. No token
    check('No token GET trip -> 401', (await req(API, 'GET', `/trips/${TRIP}`)).status === 401);
    check('No token DELETE trip -> 401', (await req(API, 'DELETE', `/trips/${TRIP}`)).status === 401);

    // 2. Stranger (Dave)
    check('Dave GET trip -> 403', (await req(API, 'GET', `/trips/${TRIP}`, DAVE)).status === 403);
    check('Dave PUT trip -> 403', (await req(API, 'PUT', `/trips/${TRIP}`, DAVE, { title: 'hacked' })).status === 403);
    check('Dave DELETE trip -> 403', (await req(API, 'DELETE', `/trips/${TRIP}`, DAVE)).status === 403);
    check('Dave POST activity -> 403', (await req(API, 'POST', `/trips/${TRIP}/activities`, DAVE, { title: 'x', dayNumber: 1 })).status === 403);
    check('Dave PUT activity -> 403', (await req(API, 'PUT', `/activities/${ACT}`, DAVE, { title: 'hacked' })).status === 403);
    check('Dave DELETE activity -> 403', (await req(API, 'DELETE', `/activities/${ACT}`, DAVE)).status === 403);
    check('Dave PATCH share -> 403', (await req(API, 'PATCH', `/trips/${TRIP}/share`, DAVE, { isPublic: true })).status === 403);
    check('Dave POST packing -> 403', (await req(API, 'POST', `/trips/${TRIP}/packing`, DAVE, { label: 'x' })).status === 403);
    check('Dave PATCH packing -> 403', (await req(API, 'PATCH', `/packing/${PACK}`, DAVE)).status === 403);
    check('Dave DELETE packing -> 403', (await req(API, 'DELETE', `/packing/${PACK}`, DAVE)).status === 403);
    check('Dave PATCH reorder -> 403', (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, DAVE, {})).status === 403);
    check('Dave POST invites -> 403', (await req(API, 'POST', `/trips/${TRIP}/invites`, DAVE, { email: 'x@test.com' })).status === 403);
    const daveList = await req(API, 'GET', '/trips', DAVE);
    check('Dave GET /trips excludes Alice trip', !daveList.json.data.some((t) => toStr(t._id) === TRIP));

    // 3. Viewer (Carol)
    check('Carol GET trip -> 200', (await req(API, 'GET', `/trips/${TRIP}`, CAROL)).status === 200);
    check('Carol PUT trip -> 403', (await req(API, 'PUT', `/trips/${TRIP}`, CAROL, { title: 'hacked' })).status === 403);
    check('Carol POST activity -> 403', (await req(API, 'POST', `/trips/${TRIP}/activities`, CAROL, { title: 'x' })).status === 403);
    check('Carol PUT activity -> 403', (await req(API, 'PUT', `/activities/${ACT}`, CAROL, { title: 'hacked' })).status === 403);
    check('Carol DELETE activity -> 403', (await req(API, 'DELETE', `/activities/${ACT}`, CAROL)).status === 403);
    check('Carol POST packing -> 403', (await req(API, 'POST', `/trips/${TRIP}/packing`, CAROL, { label: 'x' })).status === 403);
    check('Carol PATCH packing -> 403', (await req(API, 'PATCH', `/packing/${PACK}`, CAROL)).status === 403);
    check('Carol DELETE packing -> 403', (await req(API, 'DELETE', `/packing/${PACK}`, CAROL)).status === 403);
    check('Carol DELETE trip -> 403', (await req(API, 'DELETE', `/trips/${TRIP}`, CAROL)).status === 403);
    check('Carol PATCH share -> 403', (await req(API, 'PATCH', `/trips/${TRIP}/share`, CAROL, { isPublic: true })).status === 403);
    check('Carol POST invites -> 403', (await req(API, 'POST', `/trips/${TRIP}/invites`, CAROL, { email: 'x@test.com' })).status === 403);

    // 4. Editor (Bob)
    check('Bob PUT trip -> 200', (await req(API, 'PUT', `/trips/${TRIP}`, BOB, { title: 'Paris Updated' })).status === 200);
    const bobAct = await req(API, 'POST', `/trips/${TRIP}/activities`, BOB, { title: 'Orsay', dayNumber: 1 });
    check('Bob POST activity -> 201', bobAct.status === 201);
    const bobPutAct = await req(API, 'PUT', `/activities/${ACT}`, BOB, { title: 'Louvre Museum', cost: 25, tripId: OTHER_TRIP });
    check('Bob PUT activity -> 200 & tripId protected', bobPutAct.status === 200 && toStr(bobPutAct.json.data.tripId) === TRIP);
    check('Bob PATCH packing -> 200', (await req(API, 'PATCH', `/packing/${PACK}`, BOB)).status === 200);
    check('Bob DELETE trip -> 403', (await req(API, 'DELETE', `/trips/${TRIP}`, BOB)).status === 403);
    check('Bob PATCH share -> 403', (await req(API, 'PATCH', `/trips/${TRIP}/share`, BOB, { isPublic: true })).status === 403);
    check('Bob POST invites -> 403', (await req(API, 'POST', `/trips/${TRIP}/invites`, BOB, { email: 'x@test.com' })).status === 403);

    // 5. Owner (Alice) share + invite no fake account
    const shareOn = await req(API, 'PATCH', `/trips/${TRIP}/share`, ALICE, { isPublic: true });
    check('Alice PATCH share -> 200', shareOn.status === 200);
    check('shareUrl uses CLIENT_URL', shareOn.json.data.shareUrl.startsWith('https://wanderplan.example.com/shared/'));
    const SHARE_TOKEN = shareOn.json.data.shareToken;
    const invRes = await req(API, 'POST', `/trips/${TRIP}/invites`, ALICE, { email: 'newfriend@test.com', role: 'viewer' });
    check('Alice POST invites -> 201', invRes.status === 201, `got ${invRes.status}`);
    check('No new user created by invite', !store.users.some((u) => u.email === 'newfriend@test.com'));

    // 6. Public endpoint
    const pubRes = await req(API, 'GET', `/public/trips/${SHARE_TOKEN}`);
    check('Public trip -> 200', pubRes.status === 200);
    const pubTrip = pubRes.json.data.trip;
    check(
      'Public trip strips collaborators/shareToken/emails',
      pubTrip.collaborators === undefined &&
        pubTrip.shareToken === undefined &&
        pubTrip.ownerId?.email === undefined &&
        pubTrip.ownerId?._id === undefined &&
        Array.isArray(pubRes.json.data.activities)
    );
    check('Old duplicate /api/trips/public/trips/:token -> 404', (await req(API, 'GET', `/trips/public/trips/${SHARE_TOKEN}`, ALICE)).status === 404);
    await req(API, 'PATCH', `/trips/${TRIP}/share`, ALICE, { isPublic: false });
    check('Public trip after disable -> 404', (await req(API, 'GET', `/public/trips/${SHARE_TOKEN}`)).status === 404);

    // 7. Validation and 404s
    check('PUT trip bad dates -> 400', (await req(API, 'PUT', `/trips/${TRIP}`, ALICE, { startDate: '2026-12-20', endDate: '2026-12-10' })).status === 400);
    check('POST invites missing email -> 400', (await req(API, 'POST', `/trips/${TRIP}/invites`, ALICE, {})).status === 400);
    check('DELETE nonexistent activity -> 404', (await req(API, 'DELETE', '/activities/000000000000000000000000', ALICE)).status === 404);
    check('DELETE nonexistent packing -> 404', (await req(API, 'DELETE', '/packing/000000000000000000000000', ALICE)).status === 404);
    check('Malformed trip id /api/trips/abc -> 400', (await req(API, 'GET', '/trips/abc', ALICE)).status === 400);
    check('Reorder with activity from different trip -> 404', (await req(API, 'PATCH', `/trips/${TRIP}/activities/reorder`, ALICE, { activityId: OTHER_ACT, targetDay: 1, newPosition: 0 })).status === 404);

    // 8. Deletes
    check('Bob DELETE activity -> 200', (await req(API, 'DELETE', `/activities/${bobAct.json.data._id}`, BOB)).status === 200);
    check('Owner DELETE trip -> 200', (await req(API, 'DELETE', `/trips/${TRIP}`, ALICE)).status === 200);
    check('Owner repeat DELETE trip -> 404', (await req(API, 'DELETE', `/trips/${TRIP}`, ALICE)).status === 404);

    console.log(`phase1.test.js: ${passed} assertions passed`);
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
