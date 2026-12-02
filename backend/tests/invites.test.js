const path = require('path');
const { createInMemoryStore, req } = require('./helpers/inMemoryMongoose');

process.env.JWT_SECRET = 'invites_test_jwt_secret';
process.env.JWT_EXPIRY = '1d';
process.env.CLIENT_URL = 'https://wanderplan.example.com';
process.env.NODE_ENV = 'test';
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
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
    // Register owner, invitee (bob), viewer-invitee (carol), and unrelated user (dave)
    for (const n of ['owner', 'bob', 'carol', 'dave']) {
      const r = await req(API, 'POST', '/auth/register', null, {
        name: n,
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      check(`Register ${n}`, r.status === 201);
    }

    const login = async (n) => {
      const r = await req(API, 'POST', '/auth/login', null, {
        email: `${n}@test.com`,
        password: 'Test1234!'
      });
      return r.json.token;
    };

    const OWNER = await login('owner');
    const BOB = await login('bob');
    const CAROL = await login('carol');
    const DAVE = await login('dave');

    const tripRes = await req(API, 'POST', '/trips', OWNER, {
      title: 'Kyoto Retreat',
      destination: 'Kyoto, Japan',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      currency: 'USD',
      budget: 1500
    });
    const TRIP = tripRes.json.data._id;

    // 1. Owner cannot invite themselves
    const selfInvite = await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, {
      email: 'owner@test.com',
      role: 'editor'
    });
    check('Owner cannot invite self -> 400', selfInvite.status === 400, `got ${selfInvite.status}`);

    // 2. Capture dev console email fallback output & invite Bob as editor
    const logs = [];
    const origLog = console.log;
    console.log = (...args) => logs.push(args.join(' '));
    const bobInviteRes = await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, {
      email: 'bob@test.com',
      role: 'editor'
    });
    console.log = origLog;

    check('Owner invites bob -> 201', bobInviteRes.status === 201, `got ${bobInviteRes.status}`);
    check('Response does not leak token', bobInviteRes.json.data.token === undefined);
    check('Dev fallback printed CLIENT_URL invite link', logs.some((l) => l.includes('https://wanderplan.example.com/invites/')));

    const bobInviteDoc = store.invites.find((i) => i.email === 'bob@test.com');
    check('Invite created with 64-char hex token and pending status',
      Boolean(bobInviteDoc) &&
      /^[a-f0-9]{64}$/.test(bobInviteDoc.token) &&
      bobInviteDoc.status === 'pending' &&
      new Date(bobInviteDoc.expiresAt) > new Date(Date.now() + 6 * 24 * 60 * 60 * 1000)
    );

    // 3. Duplicate pending invite rejected
    const dupInvite = await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, {
      email: 'bob@test.com',
      role: 'viewer'
    });
    check('Duplicate pending invite -> 409', dupInvite.status === 409, `got ${dupInvite.status}`);

    // 4. Inviting unregistered email does NOT create a User account
    const guestInvite = await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, {
      email: 'unregistered@test.com',
      role: 'viewer'
    });
    check('Inviting unregistered email -> 201', guestInvite.status === 201);
    check('No User created for unregistered invitee', !store.users.some((u) => u.email === 'unregistered@test.com'));

    // 5. Accept invite validation & auth checks
    check('Accept without login -> 401', (await req(API, 'POST', `/invites/${bobInviteDoc.token}/accept`)).status === 401);
    check('Accept unknown token -> 404', (await req(API, 'POST', '/invites/nonexistent_token_123/accept', BOB)).status === 404);
    check('Wrong user (Dave) accepting Bob invite -> 403', (await req(API, 'POST', `/invites/${bobInviteDoc.token}/accept`, DAVE)).status === 403);

    // 6. Expired invite cannot be accepted
    await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, {
      email: 'carol@test.com',
      role: 'viewer'
    });
    const carolInvite = store.invites.find((i) => i.email === 'carol@test.com');
    carolInvite.expiresAt = new Date(Date.now() - 1000).toISOString();
    const expiredAccept = await req(API, 'POST', `/invites/${carolInvite.token}/accept`, CAROL);
    check('Expired invite -> 410', expiredAccept.status === 410, `got ${expiredAccept.status}`);

    // 7. Bob accepts valid invite
    const acceptRes = await req(API, 'POST', `/invites/${bobInviteDoc.token}/accept`, BOB);
    check('Bob accepts invite -> 200', acceptRes.status === 200 && acceptRes.json.data.role === 'editor');
    const updatedTrip = store.trips.find((t) => toStr(t._id) === TRIP);
    check('Bob added once to trip.collaborators as editor',
      updatedTrip.collaborators.filter((c) => toStr(c.userId) === toStr(store.users.find((u) => u.email === 'bob@test.com')._id)).length === 1
    );
    check('Invite marked accepted', store.invites.find((i) => i._id === bobInviteDoc._id).status === 'accepted');

    // 8. Bob can now access & edit trip; re-accept fails; re-inviting existing collaborator fails
    check('Bob can GET trip -> 200', (await req(API, 'GET', `/trips/${TRIP}`, BOB)).status === 200);
    check('Bob can PUT trip -> 200', (await req(API, 'PUT', `/trips/${TRIP}`, BOB, { title: 'Kyoto Updated' })).status === 200);
    check('Re-accepting accepted invite -> 400', (await req(API, 'POST', `/invites/${bobInviteDoc.token}/accept`, BOB)).status === 400);
    check('Re-inviting existing collaborator -> 409', (await req(API, 'POST', `/trips/${TRIP}/invites`, OWNER, { email: 'bob@test.com', role: 'viewer' })).status === 409);

    // 9. Editor Bob cannot invite others
    check('Editor Bob cannot POST invites -> 403', (await req(API, 'POST', `/trips/${TRIP}/invites`, BOB, { email: 'dave@test.com', role: 'viewer' })).status === 403);

    console.log(`invites.test.js: ${passed} assertions passed`);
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
