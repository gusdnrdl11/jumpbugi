// Template fragments are assembled by verify_offline_analysis.py; run that tool.
async function apiProxyTemplate() {
// API_PROXY_BEGIN
      result.api_requests.push({ path: address.pathname, method: request.method });
      if (server.offline || (server.holdResults && address.pathname === '/api/runs')) {
        await send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
        return;
      }
      const body = request.postData === undefined ? undefined : JSON.parse(request.postData);
      if (body && address.pathname === '/api/runs' && server.failNextBeforeCommit) {
        server.failNextBeforeCommit = false;
        server.offline = true;
        await send('Fetch.failRequest', { requestId, errorReason: 'ConnectionClosed' });
        return;
      }
      const headers = { Origin: pages.origin };
      for (const [key, value] of Object.entries(request.headers)) {
        if (['authorization', 'content-type', 'access-control-request-method',
          'access-control-request-headers'].includes(key.toLowerCase())) headers[key] = value;
      }
      const response = await fetch(new URL(address.pathname + address.search, bridge), {
        method: request.method, headers, ...(request.postData !== undefined ? { body: request.postData } : {}) });
      const raw = await response.text();
      assert.equal(response.headers.get('access-control-allow-origin'), pages.origin, 'Actual public-mode CORS');
      const event = { method: request.method, path: address.pathname, status: response.status,
        run_id: body?.run_id, player_id: body?.player_id, nickname: body?.nickname };
      server.events.push(event);
      if (body && address.pathname === '/api/runs') {
        server.runAttempts.set(body.run_id, (server.runAttempts.get(body.run_id) ?? 0) + 1);
        if (body.collection_mode === 'offline_unverified') {
          server.offlineIds ??= new Set();
          server.offlineIds.add(body.run_id);
        }
      }
      if (response.ok && body && address.pathname === '/api/players') server.players.set(body.player_id, body);
      if (response.ok && body && address.pathname === '/api/run-start') server.starts.set(body.run_id, JSON.parse(raw));
      if (response.ok && body && address.pathname === '/api/runs') {
        server.runs.set(body.run_id, JSON.parse(raw));
        server.firstReceipts ??= new Map();
        if (response.status === 201) server.firstReceipts.set(body.run_id, JSON.parse(raw).received_at);
        if (response.status === 201) server.insertions.set(body.run_id, (server.insertions.get(body.run_id) ?? 0) + 1);
        if (server.loseNextResultResponse) {
          server.loseNextResultResponse = false;
          server.offline = true;
          await send('Fetch.failRequest', { requestId, errorReason: 'ConnectionClosed' });
          return;
        }
      }
      if (address.pathname === '/api/leaderboard') result.board_requests++;
      await fulfill(requestId, response.status, raw, response.headers.get('content-type') ?? 'application/json', true);
      return;
// API_PROXY_END
}
// SCENARIOS_BEGIN
// Appended to the established isolated CDP helper by verify_offline_analysis.py.
const bridge = new URL(process.env.OFFLINE_QA_BRIDGE);
assert.equal(bridge.hostname, '127.0.0.1');
assert.equal(bridge.protocol, 'http:');
report.mode = live ? 'published-Pages-real-Oracle-labelled-QA' : 'actual-local-postgresql-public-FastAPI';
report.transport = 'Browser API traffic through a bounded QA bridge; no TLS bypass';
report.live_requests = live ? 'recorded by Python QA bridge' : 0;
report.production_writes = live ? 'labelled QA only; see SQL evidence' : 0;
report.production_deployed = live;
report.output = output;
const snapshot = async () => {
  const response = await fetch(new URL('/qa/snapshot', bridge));
  assert.equal(response.status, 200);
  return response.json();
};

async function assertPgSaved(client, server, run) {
  await client.until(`${healthy} && !${queue}.some(r=>r.run_id===${JSON.stringify(run.run_id)})`, 20000);
  const offline = server.offlineIds?.has(run.run_id);
  const data = await snapshot();
  const saved = (offline ? data.offline : data.runs).filter(row => row.run_id === run.run_id);
  assert.equal(saved.length, 1, 'Exactly one actual PostgreSQL row');
  for (const [key, value] of Object.entries(run)) {
    if (key === 'played_at') assert.equal(Date.parse(saved[0][key]), Date.parse(value));
    else assert.deepEqual(saved[0][key], value, `PostgreSQL preserves ${key}`);
  }
  assert.ok(Number.isFinite(Date.parse(saved[0].received_at)), 'Server receipt is a timestamp');
  assert.equal(Date.parse(saved[0].received_at), Date.parse(server.firstReceipts.get(run.run_id)),
    'PostgreSQL and retries preserve the original server receipt independently of the client clock');
  assert.equal(server.insertions.get(run.run_id), 1);
  const view = data.analysis.find(row => row.run_id === run.run_id);
  assert.ok(view);
  assert.equal(view.verification_status, offline ? 'unverified_offline' : 'verified_online');
  assert.equal(view.ranking_eligible, !offline);
  if (offline) {
    assert.equal(view.prize_eligible, false);
    assert.ok(!data.starts.some(row => row.run_id === run.run_id));
    assert.ok(!data.runs.some(row => row.run_id === run.run_id));
  }
  return saved[0];
}

async function play(client, browser, server, { offlineStart = false, interrupt = false } = {}) {
  const before = await client.evaluate(`${localRuns}.length`);
  await playStart(client, browser, server, !offlineStart);
  if (interrupt) await client.setOnline(false);
  const run = await finishRun(client, before);
  remember(run);
  return run;
}

async function checkBoard(client, server) {
  await client.until(healthy, 20000);
  const response = await fetch(new URL('/api/leaderboard?limit=5', bridge), { headers: { Origin: pages.origin } });
  assert.equal(response.status, 200);
  const body = await response.json();
  const visible = await client.evaluate(`${state}.leaderboard`);
  assert.deepEqual(visible, body.items, 'Latest ranking is the actual FastAPI PostgreSQL ranking');
  assert.equal(await client.evaluate(hasInternalMessage), false);
  server.lastBoard = body.items;
}

async function waitHeld(client) {
  await client.until(`${state}.retryableCount===0 && ${state}.state==='saved'`, 20000);
}

try {
  for (const browser of browsers) {
    identity.player_id = (await import('node:crypto')).randomUUID();
    identity.nickname = 'QA수집A';
    const result = { name: browser.name, checks: [], tests: [], screenshots: [], errors: [],
      api_requests: [], board_requests: 0, asset_requests: 0, blocked_requests: 0,
      developer_diagnostics: 0, stage: 'launch', stored: [], held: [], profile_restarts: 0 };
    report.browsers.push(result);
    const server = fakeApi();
    finishRun.seen.clear();
    let client = await connect(browser, result, server);
    const add = (id, description, extra = {}) => {
      result.tests.push({ id, result: 'PASS', description, ...extra });
      result.checks.push(description);
    };
    try {
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${healthy}`, 30000);
      assert.equal(await client.evaluate(statusText), '');
      const a = await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`);
      const browserId = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`);
      result.a = a;

      result.stage = 'test 1: online start, offline finish, automatic upload';
      const first = await play(client, browser, server, { interrupt: true });
      assert.match(await client.evaluate(statusText), /오프라인 모드/);
      assert.ok((await client.evaluate(queue)).some(row => row.run_id === first.run_id));
      assert.equal((await snapshot()).runs.some(row => row.run_id === first.run_id), false);
      await delay(750);
      await client.setOnline(true);
      result.stored.push(await assertPgSaved(client, server, first));
      await checkBoard(client, server);
      assert.equal(await client.evaluate(statusText), '');
      add(1, 'Online-verified round completed offline is preserved, auto-uploaded and ranked in actual PostgreSQL');

      result.stage = 'test 2: three wholly offline starts under A collected for analysis';
      const before2 = await snapshot();
      await client.setOnline(false);
      const offlineA = [];
      for (let i = 0; i < 3; i++) offlineA.push(await play(client, browser, server, { offlineStart: true }));
      for (const run of offlineA) assert.equal(run.player_id, a.player_id);
      assert.equal((await client.evaluate(queue)).length, 3);
      const atRestore = server.events.length;
      await client.setOnline(true);
      await waitHeld(client);
      const after2 = await snapshot();
      assert.equal(after2.runs.length, before2.runs.length);
      assert.deepEqual([...after2.runs].sort((a,b)=>a.run_id.localeCompare(b.run_id)), [...before2.runs].sort((a,b)=>a.run_id.localeCompare(b.run_id)));
      for (const run of offlineA) {
        assert.ok((await client.evaluate(localRuns)).some(row => row.run_id === run.run_id));
        assert.ok(!(await client.evaluate(queue)).some(row => row.run_id === run.run_id));
        assert.equal(after2.starts.some(row => row.run_id === run.run_id), false);
        assert.ok(server.events.slice(atRestore).some(e => e.run_id === run.run_id && e.status === 201));
        result.stored.push(await assertPgSaved(client, server, run));
      }
      await checkBoard(client, server);
      add(2, 'Three unverified offline rounds all auto-save in the separate analysis table; official runs/ranking unchanged');

      // Explicit legacy fixture: historical pending has no capture metadata.
      // It must never be upgraded to the new analysis route based on a 422.
      const legacy = { ...offlineA[0], run_id:(await import('node:crypto')).randomUUID() };
      result.held.push(legacy);
      await client.evaluate(`localStorage.setItem(${JSON.stringify(pendingKey)}, JSON.stringify([${JSON.stringify(legacy)}]))`);
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${healthy}`, 30000);
      assert.deepEqual(await client.evaluate(queue), [legacy]);
      assert.ok(!(await snapshot()).offline.some(row => row.run_id === legacy.run_id));

      result.stage = 'test 3: A pending round, offline rename to B and two B rounds';
      const oldPending = await play(client, browser, server, { interrupt: true });
      await client.evaluate(`document.querySelector('#nickname-edit-button').click();
        document.querySelector('#nickname-input').value='QA수집B';
        document.querySelector('#nickname-form').requestSubmit();`);
      const b = await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`);
      assert.notEqual(b.player_id, a.player_id);
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), '기록 없음');
      assert.equal(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`), browserId);
      result.b = b;
      const offlineB = [];
      for (let i = 0; i < 2; i++) offlineB.push(await play(client, browser, server, { offlineStart: true }));
      assert.ok(offlineB.every(run => run.player_id === b.player_id && run.nickname === b.nickname));
      const reconnect = server.events.length;
      await client.setOnline(true);
      await waitHeld(client);
      result.stored.push(await assertPgSaved(client, server, oldPending));
      const events = server.events.slice(reconnect);
      const registration = events.findIndex(e => e.path === '/api/players' && e.player_id === b.player_id && e.status < 300);
      const submission = events.findIndex(e => e.path === '/api/runs' && e.player_id === b.player_id);
      assert.ok(registration >= 0 && submission > registration, 'B registration succeeds before any B result submission');
      const after3 = await snapshot();
      assert.ok(after3.players.some(row => row.player_id === a.player_id && row.nickname === a.nickname));
      assert.ok(after3.players.some(row => row.player_id === b.player_id && row.nickname === b.nickname));
      assert.ok(!after3.runs.some(row => row.player_id === b.player_id));
      for (const run of offlineB) result.stored.push(await assertPgSaved(client, server, run));
      await checkBoard(client, server);
      const firstB = await play(client, browser, server);
      result.stored.push(await assertPgSaved(client, server, firstB));
      await checkBoard(client, server);
      const localB = await client.evaluate(`${localRuns}.filter(row=>row.player_id===${JSON.stringify(b.player_id)})`);
      const bestB = Math.max(...localB.map(row => row.score));
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), `${bestB.toLocaleString('ko-KR')}점`);
      add(3, 'Stable browser ID, distinct B UUID and zero initial best; original A payload and ranking preserved; B owns only B rounds',
        { offline_B_server_storage: 'PASS', reason: 'B registers first; its offline rows stay separate from official runs and A' });

      result.stage = 'test 4: full browser exit with verified, offline analysis and legacy pending';
      const restartRun = await play(client, browser, server, { interrupt: true });
      const offlineRestart = await play(client, browser, server, { offlineStart: true });
      const pendingBeforeExit = await client.evaluate(queue);
      const localBeforeExit = await client.evaluate(localRuns);
      await client.screenshot('before-exit');
      await client.close(); client = null;
      server.offline = false;
      client = await connect(browser, result, server);
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${healthy}`, 30000);
      assert.deepEqual(await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`), b);
      assert.equal(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`), browserId);
      assert.deepEqual(await client.evaluate(localRuns), localBeforeExit);
      result.stored.push(await assertPgSaved(client, server, restartRun));
      result.stored.push(await assertPgSaved(client, server, offlineRestart));
      const heldAfterExit = await client.evaluate(queue);
      assert.deepEqual(heldAfterExit, pendingBeforeExit.filter(row => ![restartRun.run_id,offlineRestart.run_id].includes(row.run_id)));
      assert.equal(await client.evaluate(statusText), '');
      result.profile_restarts++;
      await checkBoard(client, server);
      add(4, 'Full profile restart preserves owner/mode/originals and auto-saves both verified and offline analysis pending; legacy stays held');

      result.stage = 'test 5: database commit then response loss and reconnection flapping';
      server.loseNextResultResponse = true;
      const lostAck = await play(client, browser, server);
      await waitNode(() => server.offline);
      assert.ok((await snapshot()).runs.some(row => row.run_id === lostAck.run_id));
      assert.ok((await client.evaluate(queue)).some(row => row.run_id === lostAck.run_id));
      await client.setOnline(false);
      for (let i = 0; i < 3; i++) { await client.setOnline(true); await delay(40); await client.setOnline(false); }
      await client.setOnline(true);
      result.stored.push(await assertPgSaved(client, server, lostAck));
      assert.ok(server.events.some(e => e.run_id === lostAck.run_id && e.status === 200));

      server.failNextBeforeCommit = true;
      const beforeCommit = await play(client, browser, server);
      await waitNode(() => server.offline);
      assert.equal((await snapshot()).runs.some(row => row.run_id === beforeCommit.run_id), false);
      assert.ok((await client.evaluate(queue)).some(row => row.run_id === beforeCommit.run_id));
      await client.setOnline(false);
      await client.setOnline(true);
      result.stored.push(await assertPgSaved(client, server, beforeCommit));

      await client.setOnline(false);
      const offlineLostAck = await play(client, browser, server, { offlineStart: true });
      server.loseNextResultResponse = true;
      await client.setOnline(true);
      await waitNode(() => server.offline);
      assert.ok((await snapshot()).offline.some(row => row.run_id === offlineLostAck.run_id));
      assert.ok((await client.evaluate(queue)).some(row => row.run_id === offlineLostAck.run_id));
      await client.setOnline(false);
      await client.setOnline(true);
      result.stored.push(await assertPgSaved(client, server, offlineLostAck));
      assert.ok(server.events.some(e => e.run_id === offlineLostAck.run_id && e.status === 200));

      // A transport outage for results only allows multiple independently
      // verified rounds to accumulate; each start still reaches the real API.
      server.holdResults = true;
      const batch = [];
      for (let i = 0; i < 2; i++) batch.push(await play(client, browser, server));
      const queued = await client.evaluate(queue);
      assert.ok(batch.every(run => queued.some(row => row.run_id === run.run_id)));
      server.holdResults = false;
      await client.setOnline(false);
      await client.setOnline(true);
      for (const run of batch) result.stored.push(await assertPgSaved(client, server, run));
      await checkBoard(client, server);
      assert.deepEqual(await client.evaluate(queue), result.held);
      for (const run of result.held) assert.equal(server.runAttempts.get(run.run_id), 1, 'Permanent rejection is not repeatedly transmitted');
      const final = await snapshot();
      for (const run of result.stored) assert.equal(final.analysis.filter(row => row.run_id === run.run_id).length, 1);
      assert.equal(final.runs.filter(row => [a.player_id, b.player_id].includes(row.player_id)).length, 8);
      assert.equal(final.offline.filter(row => [a.player_id, b.player_id].includes(row.player_id)).length, 7);
      const scores = result.stored.filter(run => run.player_id === b.player_id).map(run => run.score);
      assert.ok(scores.slice(1).some((score, i) => score <= Math.max(...scores.slice(0, i + 1))),
        'At least one non-best B result is saved as well');
      result.non_best_saved = true;
      result.exact_stored_rows = 15;
      result.exact_ranked_rows = 8;
      result.exact_analysis_rows = 7;
      result.exact_held_rows = 1;
      await client.screenshot('final');
      add(5, 'Lost acknowledgements and pre-commit failures recover automatically; batched verified/non-best rounds all save once; only ACKed originals leave queue');
      assert.deepEqual(result.errors, []);
      result.stage = 'passed';
    } catch (error) {
      result.failure = error.message;
      result.failure_state = await client?.evaluate(`({phase:window.__JUMPBUGI__?.phase,server:window.__JUMPBUGI__?.server,
        status:document.querySelector('#ranking-status')?.textContent})`).catch(() => null);
      throw error;
    } finally {
      if (client) await client.close();
    }
  }
  report.passed = true;
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.finished_at = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, output, errors: report.errors,
    browsers: report.browsers.map(r => ({ name: r.name, stage: r.stage, checks: r.checks.length,
      stored: r.exact_stored_rows, held: r.exact_held_rows, failure: r.failure })) }, null, 2));
}
