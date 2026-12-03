const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'crud_test_jwt_secret';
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
      title: 'CRUD Check Trip',
      destination: 'Kyoto, Japan',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      currency: 'USD',
      budget: 1000
    });
    const tripId = tripRes.json.data._id;

    const otherTripRes = await req(API, 'POST', '/trips', OWNER, {
      title: 'Other Trip',
      destination: 'Osaka, Japan',
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      currency: 'USD',
      budget: 500
    });
    const otherTripId = otherTripRes.json.data._id;

    // Attach editor & viewer directly on store
    const editorUser = store.users.find((u) => u.email === 'editor@test.com');
    const viewerUser = store.users.find((u) => u.email === 'viewer@test.com');
    const tripDoc = store.trips.find((t) => toStr(t._id) === tripId);
    tripDoc.collaborators.push(
      { userId: editorUser._id, role: 'editor' },
      { userId: viewerUser._id, role: 'viewer' }
    );

    // 1. Packing GET auth, RBAC, validation
    check('GET packing no auth -> 401', (await req(API, 'GET', `/trips/${tripId}/packing`)).status === 401);
    check('GET packing stranger -> 403', (await req(API, 'GET', `/trips/${tripId}/packing`, STRANGER)).status === 403);
    check('GET packing bad id -> 400', (await req(API, 'GET', '/trips/bad-id/packing', OWNER)).status === 400);
    check('GET packing missing trip -> 404', (await req(API, 'GET', '/trips/000000000000000000000000/packing', OWNER)).status === 404);

    // 2. Create packing items + validation
    check(
      'POST packing empty label -> 400',
      (await req(API, 'POST', `/trips/${tripId}/packing`, OWNER, { label: '   ' })).status === 400
    );
    check(
      'POST packing viewer -> 403',
      (await req(API, 'POST', `/trips/${tripId}/packing`, VIEWER, { label: 'Camera' })).status === 403
    );

    const p1 = await req(API, 'POST', `/trips/${tripId}/packing`, EDITOR, { label: 'Passport' });
    check('POST packing editor -> 201', p1.status === 201);
    const packingId = p1.json.data._id;

    const getPackingViewer = await req(API, 'GET', `/trips/${tripId}/packing`, VIEWER);
    check(
      'GET packing viewer -> 200 with item',
      getPackingViewer.status === 200 &&
        getPackingViewer.json.count === 1 &&
        getPackingViewer.json.data[0].label === 'Passport'
    );

    // 3. Edit packing label & isPacked (/api/packing/:id & /api/trips/:id/packing/:itemId)
    check(
      'PUT /packing/:id viewer -> 403',
      (await req(API, 'PUT', `/packing/${packingId}`, VIEWER, { label: 'Hacked' })).status === 403
    );
    check(
      'PUT /packing/:id stranger -> 403',
      (await req(API, 'PUT', `/packing/${packingId}`, STRANGER, { label: 'Hacked' })).status === 403
    );
    check(
      'PUT /packing/:id empty body -> 400',
      (await req(API, 'PUT', `/packing/${packingId}`, EDITOR, {})).status === 400
    );
    check(
      'PUT /packing/:id empty label -> 400',
      (await req(API, 'PUT', `/packing/${packingId}`, EDITOR, { label: '  ' })).status === 400
    );

    const putDirect = await req(API, 'PUT', `/packing/${packingId}`, EDITOR, {
      label: 'Passport & JR Pass',
      isPacked: true
    });
    check(
      'PUT /packing/:id editor -> 200 updates label & isPacked',
      putDirect.status === 200 &&
        putDirect.json.data.label === 'Passport & JR Pass' &&
        putDirect.json.data.isPacked === true
    );

    // Cross-trip IDOR protection on /api/trips/:id/packing/:itemId
    check(
      'PUT /trips/:otherTripId/packing/:itemId -> 404 (IDOR guard)',
      (await req(API, 'PUT', `/trips/${otherTripId}/packing/${packingId}`, OWNER, { label: 'Nope' })).status === 404
    );
    check(
      'PATCH /trips/:otherTripId/packing/:itemId -> 404 (IDOR guard)',
      (await req(API, 'PATCH', `/trips/${otherTripId}/packing/${packingId}`, OWNER)).status === 404
    );
    check(
      'DELETE /trips/:otherTripId/packing/:itemId -> 404 (IDOR guard)',
      (await req(API, 'DELETE', `/trips/${otherTripId}/packing/${packingId}`, OWNER)).status === 404
    );

    const putScoped = await req(API, 'PUT', `/trips/${tripId}/packing/${packingId}`, OWNER, {
      label: 'Passport, JR Pass & Cash'
    });
    check(
      'PUT /trips/:id/packing/:itemId owner -> 200',
      putScoped.status === 200 && putScoped.json.data.label === 'Passport, JR Pass & Cash'
    );

    const patchScoped = await req(API, 'PATCH', `/trips/${tripId}/packing/${packingId}`, EDITOR);
    check(
      'PATCH /trips/:id/packing/:itemId editor -> 200 toggles isPacked',
      patchScoped.status === 200 && patchScoped.json.data.isPacked === false
    );

    const delScoped = await req(API, 'DELETE', `/trips/${tripId}/packing/${packingId}`, EDITOR);
    check('DELETE /trips/:id/packing/:itemId editor -> 200', delScoped.status === 200);
    check(
      'GET /trips/:id/packing after delete -> empty',
      (await req(API, 'GET', `/trips/${tripId}/packing`, OWNER)).json.count === 0
    );

    // 4. Activity Edit CRUD (preserving lat/lng + budget recalculation)
    const createAct = await req(API, 'POST', `/trips/${tripId}/activities`, OWNER, {
      dayNumber: 1,
      title: 'Fushimi Inari',
      category: 'sightseeing',
      time: '08:00',
      location: { name: 'Kyoto Station', lat: 34.9671, lng: 135.7727 },
      cost: 25,
      notes: 'Early morning hike'
    });
    check('POST activity -> 201', createAct.status === 201);
    const actId = createAct.json.data._id;

    check(
      'PUT /activities/:id viewer -> 403',
      (await req(API, 'PUT', `/activities/${actId}`, VIEWER, { title: 'No' })).status === 403
    );
    check(
      'PUT /activities/:id empty title -> 400',
      (await req(API, 'PUT', `/activities/${actId}`, EDITOR, { title: '  ' })).status === 400
    );
    check(
      'PUT /activities/:id negative cost -> 400',
      (await req(API, 'PUT', `/activities/${actId}`, EDITOR, { cost: -10 })).status === 400
    );

    const updateAct = await req(API, 'PUT', `/activities/${actId}`, EDITOR, {
      title: 'Fushimi Inari & Tea',
      category: 'food',
      time: '09:30',
      location: { name: 'Fushimi Inari Taisha' },
      cost: 60,
      notes: 'Matcha afterwards'
    });
    check(
      'PUT /activities/:id editor -> 200 preserves lat/lng and updates fields',
      updateAct.status === 200 &&
        updateAct.json.data.title === 'Fushimi Inari & Tea' &&
        updateAct.json.data.category === 'food' &&
        updateAct.json.data.cost === 60 &&
        updateAct.json.data.location.name === 'Fushimi Inari Taisha' &&
        updateAct.json.data.location.lat === 34.9671 &&
        updateAct.json.data.location.lng === 135.7727
    );

    const budgetRes = await req(API, 'GET', `/trips/${tripId}/budget`, VIEWER);
    check(
      'Budget reflects edited activity cost/category',
      budgetRes.status === 200 &&
        budgetRes.json.data.total === 60 &&
        budgetRes.json.data.byCategory.find((c) => c.category === 'food')?.total === 60
    );

    console.log(`crud.test.js: ${passed} assertions passed`);
    server.closeAllConnections?.();
    server.close();
    process.exit(0);
  } catch (err) {
    console.error(err);
    server.closeAllConnections?.();
    server.close();
    process.exit(1);
  }
})();
