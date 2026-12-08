import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { readInteractions } from './admin-interactions.mjs';
import { villageTime } from './engine/exchanges.mjs';

const adminUrl = process.env.DALECREST_TEST_ADMIN_URL;
test('pilot reports distinguish experience, recall, an applied response and its outcome across village dates', { skip: !adminUrl }, async () => {
  const name = 'dalecrest_interactions_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  let pool;
  try {
    await admin.query('CREATE DATABASE ' + name);
    const url = new URL(adminUrl);
    url.pathname = '/' + name;
    process.env.DATABASE_URL = url.href;
    const database = await import('./db.mjs');
    pool = database.pool;
    await database.initialize();
    const read = input => readInteractions(pool, input);
    assert.equal((await read({})).pilot, null);
    await pool.query('UPDATE dalecrest.world SET state=state || $1::jsonb', [JSON.stringify({
      minute: 1550, happenings: true, happeningsPilot: { start: 1380, end: 11460 }
    })]);
    const event = async (minute, text, people, data) => (await pool.query(
      "INSERT INTO dalecrest.events(minute,kind,actor_ids,description,outcome) VALUES ($1,'social',$2,$3,$4) RETURNING id",
      [minute,people,text,data])).rows[0].id;
    const text = 'Agnes told Mabel who had left the gift.';
    const original = await event(1400,text,['agnes','mabel'],{ happening:'gossip', thread:7, toldBy:'agnes', learnedBy:'mabel' });
    const privateClue = await event(1401,'A quiet word at the well.',['agnes'],{ happening:'gossip', memoryRecipients:['mabel'] });
    const rumor = await event(1402,'A different tale.',['agnes'],{ happening:'gossip',thread:7 });
    const memory = { minute:1400,kind:'gossip',thread:7,toldBy:'agnes',source:'told',key:'mabel:9' };
    const matter = 'matter:7:watch', hill = 'pastime:ramble:hill', wood = 'pastime:ramble:wood', rest = 'rest:home';
    const menu = [matter, hill, wood, rest].map(value => ({ value, description: value + ' description' }));
    const trace = async (actor, at, choice, ended, memories = [], context = [], options = menu) => (await pool.query(
      `INSERT INTO dalecrest.decision_traces(actor_id,model,endpoint,request_body,observed_minute,status,applied_minute,ended_minute,menu_audit,choice)
       VALUES ($1,'chooser','test',$2,$3,'applied',$3,$4,$5,$6) RETURNING id`,
      [actor,JSON.stringify({ questions:[{ choices:options }],input:[{content:[{data:{recentMemories:context,openMatters:['A gift was left.']}}]}] }),
        at,ended,{happeningMemories:memories},choice])).rows[0].id;
    await trace('mabel',1410,rest,1415,[memory],[villageTime(1400) + ': ' + text]);
    const followed = await trace('mabel',1450,matter,1460,[memory],[villageTime(1400) + ': ' + text]);
    const mentioned = await trace('mabel',1480,rest,1485,[memory],['A mismatching memory'],[{value:rest,description:'Rest at home'}]);
    await pool.query(`UPDATE dalecrest.decision_traces SET menu_audit=menu_audit || '{"happeningMatterIds":[7]}'::jsonb WHERE id=$1`,[mentioned]);
    const withoutMemory = await trace('mabel',1501,matter,1510);
    const pastime = await trace('agnes',1502,wood,1510);
    const waiting = await trace('agnes',1520,hill,null);
    const unavailable = await trace('hugh',1525,hill,1525);
    await pool.query("UPDATE dalecrest.decision_traces SET status='unavailable', applied_minute=NULL, ended_minute=NULL WHERE id=$1",[unavailable]);
    const miss = await event(1460,'Mabel called but found nobody.',['mabel'],{ happening:'missedMeeting',thread:7 });
    const incidental = await event(1454,'Somebody else said something.',['agnes','mabel'],{ happening:'gossip',thread:7 });
    for (const [at, id] of [[1460,miss],[1454,incidental]]) await pool.query(
      "INSERT INTO dalecrest.decision_steps(trace_id,minute,kind,event_id) VALUES ($1,$2,'chronicle',$3)",[followed,at,id]);
    const ramble = await event(1510,'Agnes found a clear path.',['agnes'],{ happening:'pastime',actionTraceId:pastime });

    const before = await read({view:'resident',resident:'mabel',day:'1'});
    assert.equal(before.total,2);
    assert.ok(before.rows.some(r => r.id === privateClue));
    assert.ok(!before.rows.some(r => r.id === rumor));
    const first = before.rows.find(r => r.id===original);
    assert.equal(first.source,'Heard from Agnes Reed');
    assert.equal(first.recalled,2);
    assert.equal(first.followed,2);
    const links = await read({view:'experience',resident:'mabel',id:original});
    assert.equal(links.total,4);
    assert.ok(links.rows.some(r => r.id===mentioned && r.mentioned && !r.recalled && !r.same));
    assert.ok(links.rows.some(r => r.id===withoutMemory && r.same && r.chosen && !r.recalled));
    assert.ok(links.rows.some(r => !r.chosen && r.recalled));
    const {decision} = await read({view:'decision',id:followed});
    assert.equal(decision.options.filter(o => o.selected).length,1);
    assert.deepEqual(decision.results.map(r => r.id),[miss]);
    assert.equal((await read({view:'event',id:miss})).text,'Mabel called but found nobody.');
    const report = await read({view:'activities',day:'2'});
    const walking = report.rows.find(r => r.key==='pastime:ramble');
    assert.deepEqual([report.menus,report.offered,report.chosen,report.started],[6,5,5,4]);
    assert.deepEqual([walking.offered,walking.choices,walking.started,walking.people,walking.outcomes],[5,3,2,1,1]);
    const runs = await read({view:'activity',key:'pastime:ramble',day:'2'});
    assert.equal(runs.rows.find(t => t.id===pastime).results[0].id,ramble);
    assert.equal(runs.rows.find(t => t.id===waiting).status,'Open at cutoff');
    assert.equal(runs.rows.find(t => t.id===unavailable).status,'Did not start during the pilot');
    assert.equal((await read({view:'activities',day:'2',offset:8})).rows[0].offered,0);
    assert.equal((await read({view:'decision',id:withoutMemory})).decision.status,'Ended without a linked outcome');
    await assert.rejects(read({view:'activities',day:3}), e => e.status===400);
    await assert.rejects(read({view:'decision',id:'bogus'}), e => e.status===400);
    await assert.rejects(read({view:'experience',resident:'mabel',id:rumor}), e => e.status===404);
    await pool.query("UPDATE dalecrest.world SET state=(state - 'happenings') || jsonb_build_object('minute',11461)");
    assert.equal((await read({view:'activities'})).pilot.active,false);
  } finally {
    await pool?.end();
    await admin.query('DROP DATABASE IF EXISTS ' + name);
    await admin.end();
  }
});
