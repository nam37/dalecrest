import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { check } from './admin-skill-rules.mjs';
import { readResidents } from './resident-store.mjs';
import { catalogFor } from './engine/skills.mjs';
import { villageTime } from './engine/exchanges.mjs';

// The table prefix is fixed by the module registering a plan, never by HTTP input.
export function planEditor({table,route,defaults,validate,activity,trial,dependencies=()=>({})}){
  if(!['building','fair','salt'].includes(table))throw Error('Invalid plan table');
  const commands=['config','save','preview','publish'].map(op=>route+'-'+op);
  const planKey=table+'Plan',revisionKey=table+'Revision';
  const schema = `
  CREATE TABLE IF NOT EXISTS dalecrest.${table}_revisions (
    revision integer PRIMARY KEY, minute bigint NOT NULL, operator text NOT NULL, reason text NOT NULL,
    before jsonb NOT NULL, config jsonb NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS dalecrest.${table}_drafts (
    operator text PRIMARY KEY, version integer NOT NULL, revision integer NOT NULL, config jsonb NOT NULL
  );
  CREATE TABLE IF NOT EXISTS dalecrest.${table}_previews (
    operator text PRIMARY KEY, token uuid NOT NULL, proposal jsonb NOT NULL, tested_at timestamptz NOT NULL
  );`;

  async function run(db,command,input,operator){
    check(/^[a-z][a-z0-9-]{0,39}$/.test(operator??''),'An operator is required.',403);
    const publish=command===route+'-publish';
    const {rows:[row]}=await db.query('SELECT state FROM dalecrest.world WHERE id=1'+(publish?' FOR UPDATE':''));
    check(row,'The village is unavailable.',503);
    const world=row.state, revision=world[revisionKey]??0;
    const before=world[planKey]??defaults();
    if(command===route+'-config' || command===route+'-preview'){
      const {rows:[map]}=await db.query('SELECT state FROM dalecrest.map WHERE id=1');
      const state={world,map:map.state,actors:await readResidents(db)};
      if(command===route+'-config'){
        const {rows}=await db.query(`SELECT revision, minute::int, operator, reason, before FROM dalecrest.${table}_revisions ORDER BY revision DESC LIMIT 12`);
        const {rows:[saved]}=await db.query(`SELECT version, revision, config FROM dalecrest.${table}_drafts WHERE operator=$1`,[operator]);
        const skills=[...catalogFor(world).values()].flatMap(s=>s.nodes.map(n=>({id:s.id+'/'+n.id,name:s.name+' · '+n.name})));
        return {revision,config:before,defaults:defaults(),saved,skills,...activity(state),
          history:rows.map(entry=>({...entry,at:villageTime(entry.minute)}))};
      }
      check(input?.expected===revision,'The published settings changed. Reload before continuing.',409);
      const config=validate(input.draft,world);
      const proposal={revision,config,skillRevision:world.skillRevision??0,catalogRevision:world.catalogRevision??0,...dependencies(world)};
      const comparison=trial(state,before,config,revision);
      const hash=randomUUID();
      await db.query(`INSERT INTO dalecrest.${table}_previews(operator,token,proposal,tested_at) VALUES ($1,$2,$3,now())
        ON CONFLICT (operator) DO UPDATE SET token=excluded.token, proposal=excluded.proposal, tested_at=now()`,[operator,hash,proposal]);
      return {revision,hash,trial:comparison};
    }
    check(input?.expected===revision,'The published settings changed. Reload before continuing.',409);
    const config=validate(input.draft,world);
    if(command===route+'-save'){
      check(Number.isSafeInteger(input.version) && input.version>=0,'Choose the current draft version.');
      const {rows:[saved]}=await db.query(`INSERT INTO dalecrest.${table}_drafts(operator,version,revision,config)
        VALUES ($1,1,$2,$3) ON CONFLICT (operator) DO UPDATE SET version=${table}_drafts.version+1,
        revision=excluded.revision, config=excluded.config WHERE ${table}_drafts.version=$4 RETURNING version`,
        [operator,revision,config,input.version]);
      check(saved,'A newer draft exists. Reload before saving.',409);
      return saved;
    }
    check(publish,'Unknown plan command.');
    const reason=typeof input.reason==='string'?input.reason.trim():'';
    check(reason && reason.length<=300,'Give a reason of up to 300 characters.');
    const {rows:[test]}=await db.query(`SELECT token, proposal FROM dalecrest.${table}_previews
      WHERE operator=$1 AND tested_at>now()-interval '30 minutes' FOR UPDATE`,[operator]);
    check(test && input.hash===test.token && isDeepStrictEqual(test.proposal,
      {revision,config,skillRevision:world.skillRevision??0,catalogRevision:world.catalogRevision??0,...dependencies(world)}),
      'Test these exact settings again before publishing.',409);
    await db.query(`INSERT INTO dalecrest.${table}_revisions(revision,minute,operator,reason,before,config)
      VALUES ($1,$2,$3,$4,$5,$6)`,[revision+1,world.minute,operator,reason,before,config]);
    world[planKey]=config;
    world[revisionKey]=revision+1;
    await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1',[world]);
    return {revision:revision+1,at:villageTime(world.minute)};
  }
  return {commands,schema,run};
}
