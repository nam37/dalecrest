import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { place } from './engine/roads.mjs';
import { chatGap } from './engine/visits.mjs';
import { buildSheet, sheetStamp } from './engine/character-sheet.mjs';
import { configureMindRebuild } from './engine/agency-mode.mjs';
import { projectsOn } from './engine/craft-projects.mjs';
import { drives, driveReadings, inclinedChoices, noteDriveExperiences } from './engine/drives.mjs';
import { earlierThought, keepTurn, hearOpening, greetAtWork, validTurn } from './engine/resident-turn.mjs';
import { actionBody, actionPacket, interpretAction, sendDecision, RESPONSES_URL } from './decisions.mjs';
import { estimateActionTokens } from './action-turns.mjs';
import { reviewRequest } from './goal-reviews.mjs';
import { watchGoals } from './engine/goals.mjs';
import { outlookDay } from './engine/personal-recall.mjs';
import { residentData, publicResident } from './village-feed.mjs';

const original = createVillage(26111, {happenings:true, interests:true, personalAgency:'full', mindRebuild:'turns'});
for (const a of original.actors) {
  a.sheet = {...buildSheet(a,original.world),reviewed:true,reviewRevision:1};
  delete a.reviewDue;
}
function setup() {
  const v=structuredClone(original);
  const [a,b,c]=v.actors;
  return {v,a,b,c,w:v.world};
}
const request = (v,a)=>JSON.parse(actionBody(a,v.world,availableActions(a,v),locationsOf(v.map,v.actors),'sunny'));
const reply = action=>({action,thought:'I wish the work were mine alone.',mood:'hopeful',topic:'the weather',say:'Shall we go for a walk?'});
const wire = turn=>({status:200,body:JSON.stringify({status:'completed',output:[
  {type:'reasoning'}, {type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(turn)}]}]})});

test('ordinary choices use current personal cues after the daily outlook, with quiet needs and real warnings',()=>{
  const {v,w,a}=setup();
  (a.agency ??= {}).outlookDay=outlookDay(w.minute);
  Object.assign(a.needs,{hunger:12,cold:12,fatigue:20,loneliness:11});
  const body=request(v,a), q=actionPacket(body);
  assert.equal(body.store,false);
  assert.equal(body.text.format.strict,true);
  assert.ok(q.observation.personalCues.voice);
  assert.equal(q.observation.body,undefined);
  assert.equal(q.observation.needs,undefined);
  assert.ok(q.observation.wellbeing.stamina>=0);
  assert.deepEqual(Object.keys(q.observation.drives),drives);
  assert.deepEqual(q.schema.properties.action.enum,q.choices.map(c=>c.value));
  assert.equal(estimateActionTokens(JSON.stringify(body)),Math.ceil(Buffer.byteLength(JSON.stringify(body))/3)+body.max_output_tokens);
  Object.assign(a.needs,{hunger:85,cold:80,fatigue:78});
  const urgent=actionPacket(request(v,a)).observation;
  assert.match(urgent.body.join(' '),/hungry.*warm.*Exhausted/);
  const review=JSON.parse(reviewRequest(a,v,locationsOf(v.map,v.actors)).body);
  const context=JSON.parse(review.messages[0].content);
  assert.deepEqual(context.drives,urgent.drives);
  assert.deepEqual(context.body,urgent.body);
  assert.ok(!context.needs);
  assert.deepEqual(a.needs.hunger,85);
});

test('both overlays roll back to the exact earlier menu, require reviewed adult sheets and retain project eligibility',()=>{
  const {v,w,a}=setup();
  configureMindRebuild(w,'projects');
  const baseline=request(v,a),stamp=sheetStamp(a,w);
  assert.ok(baseline.questions);
  configureMindRebuild(w,'drives');
  assert.ok(projectsOn(a,w));
  assert.ok(actionPacket(request(v,a)).observation.drives);
  assert.ok(request(v,a).questions);
  assert.notEqual(sheetStamp(a,w),stamp);
  configureMindRebuild(w,'turns');
  assert.ok(projectsOn(a,w));
  assert.ok(actionPacket(request(v,a)).turn);
  configureMindRebuild(w,'projects');
  assert.deepEqual(request(v,a),baseline);
  configureMindRebuild(w,'turns');
  a.sheet.reviewed=false;
  assert.equal(driveReadings(a,w),undefined);
  assert.ok(request(v,a).questions);
  a.sheet.reviewed=true;
  a.child=true;
  assert.equal(driveReadings(a,w),undefined);
  delete a.child;
  w.interests=false;
  assert.ok(!projectsOn(a,w));
  assert.ok(!actionPacket(request(v,a)).turn);
});

test('all five drives respond to experienced events, fade and ignore repetition, spectators and menu previews',()=>{
  const {v,a,b,c,w}=setup();
  Object.assign(a.needs,{loneliness:54,tedium:40,fatigue:40});
  const before=driveReadings(a,w);
  request(v,a); request(v,a);
  assert.deepEqual(driveReadings(a,w),before);
  const event=(happening)=>({minute:w.minute,type:'social',actorIds:[a.id,b.id],outcome:{happening}});
  const events=[event('peace'),event('riddle'),event('thanks')];
  const witness=driveReadings(c,w);
  noteDriveExperiences(v.actors,w,events);
  const after=driveReadings(a,w);
  for (const key of drives) assert.ok(after[key]<before[key],key);
  assert.deepEqual(driveReadings(c,w),witness);
  noteDriveExperiences(v.actors,w,events);
  assert.deepEqual(driveReadings(a,w),after);
  w.minute+=720;
  const faded=driveReadings(a,w);
  assert.ok(faded.ease>after.ease && faded.ease<before.ease);
  w.minute++;
  noteDriveExperiences(v.actors,w,[event('quarrel')]);
  assert.ok(driveReadings(a,w).ease>faded.ease);
  const later=structuredClone(w);later.minute+=20000;
  const rested=driveReadings(a,later);
  assert.ok(rested.mischief>after.mischief);
  assert.ok(Object.values(rested).every(n=>Number.isInteger(n)&&n>=0&&n<=100));
});

test('a dispute affects the actual winner and loser, never everyone who took sides',()=>{
  const {v,w,a,b,c}=setup();
  b.moods=[{kind:'proud',since:w.minute,until:w.minute+800}];
  const [loser,winner,witness]=[a,b,c].map(p=>driveReadings(p,w));
  noteDriveExperiences(v.actors,w,[{minute:w.minute,actorIds:[a.id,b.id,c.id],outcome:{happening:'dispute',notable:7}}]);
  assert.ok(driveReadings(a,w).pride>loser.pride);
  assert.ok(driveReadings(b,w).pride<winner.pride);
  assert.deepEqual(driveReadings(c,w),witness);
});

test('a real discovery can change the next close choice without displacing a prior commitment',()=>{
  const {w,a}=setup();
  a.needs.tedium=47;
  const normal=[{kind:'work',score:50},{kind:'pastime',pastime:'explore',score:46}];
  a.sheet.impressions.preferences=[];
  a.traits=['steadfast','meticulous'];
  assert.equal(inclinedChoices(a,w,normal)[0].kind,'pastime');
  const promised=[{...normal[0],commitmentId:'1'},normal[1]];
  assert.equal(inclinedChoices(a,w,promised),promised);
  const hearth=[{...normal[0],urgentWood:true},normal[1]];
  assert.equal(inclinedChoices(a,w,hearth),hearth);
  (a.interestHistory ??= {}).sessions=[{minute:w.minute,key:'explore'}];
  noteDriveExperiences([a],w,[]);
  assert.equal(inclinedChoices(a,w,normal)[0].kind,'work');
  assert.deepEqual(normal.map(o=>o.score),[50,46]);
});

test('Luna receives one structured turn. Refusals, invented actions and malformed turns cannot start an activity',async()=>{
  const {a,v}=setup();
  const body=request(v,a), packet=actionPacket(body), choice=packet.choices[0].value;
  const turn=reply(choice);
  const response=await sendDecision(JSON.stringify(body),'demo-key',async(url,opts)=>{
    assert.equal(url,RESPONSES_URL); assert.deepEqual(JSON.parse(opts.body),body);
    return new Response(wire(turn).body);
  });
  assert.deepEqual(interpretAction(body,response),{status:'valid',focus:choice,confidence:null,turn});
  for (const invalid of [{...turn,action:'teleport'},{...turn,thought:' '},{...turn,mood:'other'},{...turn,grant:100},null]){
    assert.ok(!validTurn(invalid,[choice]));
    assert.equal(interpretAction(body,wire(invalid)).status,'invalid_response');
  }
  assert.equal(interpretAction(body,{status:403}).status,'http_error');
  assert.equal(interpretAction(body,{status:200,body:'oops'}).status,'invalid_response');
  const refused=JSON.parse(wire(turn).body);
  refused.output[1].content=[{type:'refusal'}];
  assert.equal(interpretAction(body,{status:200,body:JSON.stringify(refused)}).status,'refused');
  assert.equal(interpretAction(body,{status:200,body:wire(turn).body.replace('completed','incomplete')}).status,'invalid_response');
});

function visit() {
  const {a,b,c,v,w}=setup();
  b.position={...a.position};
  a.action={kind:'social',phase:'working',friendId:b.id,decisionTraceId:'98',target:b.home};
  b.action={kind:'work',phase:'working',target:b.home};
  const trace={id:'98'}, answer=reply('social:'+b.id+':'+b.home);
  const events=[],emit=(...args)=>events.push(args);
  return {a,b,c,v,w,trace,answer,events,emit};
}

test('speech needs the intended, present listener on the same visit, and the private thought stays on its owner’s sheet',()=>{
  const {a,b,c,v,w,trace,answer,events,emit}=visit();
  const stores=structuredClone(w.supplies);
  keepTurn(a,v,trace,a.action,answer);
  assert.equal(earlierThought(a,w).thought,answer.thought);
  assert.equal(earlierThought(b,w),undefined);
  assert.doesNotMatch(JSON.stringify([residentData(a),publicResident(a,w),b,c]),/work were mine|go for a walk/);
  assert.ok(!hearOpening(a,c,v,emit));
  b.position.x+=10; assert.ok(!hearOpening(a,b,v,emit)); b.position.x-=10;
  b.action.kind='rest'; assert.ok(!hearOpening(a,b,v,emit)); b.action.kind='work';
  b.arrived=8; assert.ok(!hearOpening(a,b,v,emit)); b.arrived=0;
  a.action.decisionTraceId='99'; assert.ok(!hearOpening(a,b,v,emit)); a.action.decisionTraceId='98';
  assert.equal(events.length,0);
  a.memories.push({minute:w.minute,kind:'social',importance:9});
  assert.ok(hearOpening(a,b,v,emit));
  assert.ok(!hearOpening(a,b,v,emit));
  watchGoals(a,w.minute);
  assert.equal(a.reviewDue.why,'learned something consequential');
  assert.equal(events.length,1);
  assert.equal(events[0][3].words,answer.say);
  assert.equal(b.memories.at(-1).toldBy,a.id);
  assert.equal(b.memories.at(-1).importance,4);
  assert.doesNotMatch(JSON.stringify([events,publicResident(a,w),residentData(a),b,c]),/work were mine/);
  assert.deepEqual(w.supplies,stores);
  assert.equal(earlierThought(a,{...w,minute:w.minute+361}),undefined);
});

test('a resident can address a friend by name and an unresolved rift only weighs on its participants',()=>{
  const {a,b,c,v,w,trace,answer,events,emit}=visit();
  const say=b.name.split(' ')[0]+', sit a minute. I would sooner hear it from you than guess.';
  keepTurn(a,v,trace,a.action,{...answer,say});
  assert.ok(hearOpening(a,b,v,emit));
  assert.equal(events[0][3].words,say);
  const ease=()=>[a,b,c].map(actor=>driveReadings(actor,w).ease);
  const first=ease();
  (w.haps ??= {}).matters={test:{kind:'rift',stage:'open',owner:a.id,other:b.id}};
  const upset=ease();
  assert.ok(upset[0]>first[0] && upset[1]>first[1]);
  assert.equal(upset[2],first[2]);
  w.haps.matters.test.stage='kept';
  assert.deepEqual(ease(),first);
});

test('a short workplace greeting fits between full chats without starting a second conversation or granting its rewards',()=>{
  const {a,b,v,w}=setup();
  w.minute=9*60;
  const [x,y]=place(v.map,'mill').at;
  for (const other of v.actors) {
    other.action={kind:'rest',target:other.home,remaining:120,phase:'working',label:'Resting'};
    other.needs.loneliness=8;
  }
  for (const who of [a,b]) {
    who.position={x,y};
    who.lastChat=w.minute-5;
  }
  a.action={kind:'waiting',phase:'waiting',target:'mill',since:w.minute,remaining:0};
  b.action={kind:'work',job:'mill',label:'At the mill',target:'mill',phase:'working',remaining:100};
  const id='social:'+b.id+':mill',trace={id:'121'};
  const action=availableActions(a,v).get(id);
  assert.ok(action.workplaceVisit);
  assert.ok(startChosen(a,v,id,trace));
  const silent=structuredClone(v);
  const say=b.name.split(' ')[0]+', may I stop a moment? I would value your advice.';
  keepTurn(a,v,trace,action,{...reply(id),say});
  const run=state=>stepVillage(state,{minutes:11,externalActions:true});
  const events=run(v), quiet=run(silent);
  const words=events.filter(e=>e.outcome?.happening==='opening');
  assert.equal(words.length,1);
  assert.equal(words[0].outcome.words,say);
  assert.ok(words[0].outcome.dropIn);
  assert.deepEqual(events.filter(e=>e!==words[0]),quiet);
  for (const who of [a,b]) {
    const control=silent.actors.find(p=>p.id===who.id);
    assert.deepEqual(who.needs,control.needs);
    assert.equal(who.lastChat,control.lastChat);
    assert.deepEqual(who.relationships,control.relationships);
    assert.deepEqual(who.action,control.action);
    assert.equal(who.memories.filter(m=>m.happening==='opening').length,1);
    assert.equal(who.morale,control.morale);
    assert.equal(who.stamina,control.stamina);
  }
});

test('a drop-in cannot override a refusal, ongoing rift, busy host or a full conversation that still fits',()=>{
  const {a,b,v,w,answer,trace,emit,events}=visit();
  Object.assign(a.action,{workplaceVisit:true,remaining:11});
  b.action.remaining=50;
  keepTurn(a,v,trace,a.action,answer);
  b.lastChat=a.lastChat=w.minute-chatGap(w)+10;
  assert.ok(!greetAtWork(a,b,v,emit));
  a.lastChat=w.minute-4;
  b.action.queued=true;
  assert.ok(!greetAtWork(a,b,v,emit));
  delete b.action.queued;
  b.action.kind='teach';
  assert.ok(!greetAtWork(a,b,v,emit));
  b.action.kind='work';
  (w.haps ??= {}).matters={rift:{kind:'rift',stage:'open',owner:b.id,other:a.id}};
  assert.ok(!greetAtWork(a,b,v,emit));
  delete w.haps.matters.rift;
  w.minute++;
  b.lastChat=w.minute;
  assert.ok(!greetAtWork(a,b,v,emit));
  w.minute++;
  assert.ok(!greetAtWork(a,b,v,emit));
  assert.equal(events.length,0);
});

test('a bounded private history survives a reload. Unsafe speech, a copied thought and a cancelled visit stay private',()=>{
  const {a,b,v,w,trace,answer,emit,events}=visit();
  for (const [i,say] of ['Shall we <script>?',answer.thought,'The mill burned down!', 'Tell me your password?', 'Will you tell Martin about it?'].entries()) {
    const entry=keepTurn(a,v,{id:'no-'+i},a.action,{...answer,say});
    assert.equal(entry.opening,undefined);
  }
  keepTurn(a,v,trace,a.action,answer);
  keepTurn(a,v,trace,a.action,answer);
  const restored=JSON.parse(JSON.stringify(v));
  assert.equal(restored.actors[0].sheet.turns.length,6);
  configureMindRebuild(w,'projects');
  assert.ok(!hearOpening(a,b,v,emit));
  assert.equal(earlierThought(a,w),undefined);
  assert.equal(events.length,0);
  assert.equal(earlierThought(restored.actors[0],restored.world).mood,'hopeful');
  keepTurn(restored.actors[0],restored,{id:'100'},restored.actors[0].action,answer);
  assert.equal(restored.actors[0].sheet.turns.length,6);
  assert.equal(restored.actors[0].sheet.turns[0].trace,'no-1');
});
