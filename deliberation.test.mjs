import test from 'node:test';
import assert from 'node:assert/strict';
import { importantChoice, importantReview, tiers, tierAvailable } from './deliberation.mjs';
import { connectedMemories } from './engine/personal-recall.mjs';
import { createVillage, locationsOf } from './sim.mjs';
import { buildSheet } from './engine/character-sheet.mjs';
import { reviewRequest, goalBudget, goalDailyBudget } from './goal-reviews.mjs';
import { validRole } from './tools/codex-trial.mjs';

const menu = (...choices) => new Map(choices.map((choice,n)=>[String(n),choice]));
const rest = { kind:'rest' };
const visit = { kind:'social', friendId:'robin' };

test('only live, consequential alternatives can claim a deeper turn', () => {
  const a = { needs:{hunger:25,fatigue:5,cold:0} };
  assert.equal(importantChoice(a, menu(rest,visit)),undefined);
  assert.equal(importantChoice(a, menu({projectKey:'p'})),undefined);
  assert.equal(importantChoice(a, menu(rest,{kind:'pastime',projectKey:'p'})),'personal plan');
  assert.equal(importantChoice(a, menu(rest,{pursuitKey:'p'})),'personal plan');
  assert.equal(importantChoice(a, menu(rest,{kind:'matter',peerId:'elena'})),'unfinished business');
  assert.equal(importantChoice(a, menu(rest,{requestId:'r',verb:'accept'})),'promise');
  assert.equal(importantChoice(a, menu({kind:'pastime'},{commitmentId:'r'})),'competing plans');
  a.goalBook=[{status:'active',kind:'evidence',about:'robin'}];
  assert.equal(importantChoice(a,menu(rest,visit)),'relationship');
  assert.equal(importantReview(a,100),'relationship');
  a.needs.hunger=72;
  assert.equal(importantChoice(a,menu(rest,visit)),undefined);
  assert.equal(importantChoice(a,menu(rest,{kind:'ballot'})),'ballot');
  assert.equal(importantReview({lastReview:50,memories:[{minute:48,kind:'life'},{minute:70,kind:'life'}]},65),undefined);
  assert.equal(importantReview({lastReview:50,memories:[{minute:70,kind:'life'}]},71),'personal event');
  assert.equal(importantReview({reviewDue:{why:'learned something consequential'}},100),'important news');
  assert.equal(importantReview({agency:{craft:{status:'active'}}},100),'unfinished plan');
});

test('both upgrades respect the ratio, per-person cooldown and remaining daily premium tokens', async () => {
  assert.deepEqual([goalBudget,goalDailyBudget],[240000,1440000]);
  for (const kind of ['review','action']) {
    const tier = tiers[kind];
    const row = { recent_calls:tier.every-2, deeper:0, own:0, premium_tokens:0 };
    const db = { query:async(sql,p)=>{
      assert.match(sql,kind==='action'?/decision_traces/:/goal_reviews/);
      assert.deepEqual(p,[tier.model,'alice']);
      return { rows:[row] };
    } };
    const allowed = () => tierAvailable(db,kind,'alice',3600);
    assert.equal(await allowed(),false);
    row.recent_calls++;
    assert.equal(await allowed(),true);
    row.deeper++;
    assert.equal(await allowed(),false);
    row.recent_calls+=tier.every;
    row.own++;
    assert.equal(await allowed(),false);
    row.own=0;
    row.premium_tokens=tier.daily-3600;
    assert.equal(await allowed(),true);
    row.premium_tokens++;
    assert.equal(await allowed(),false);
  }
  assert.ok(validRole('action',tiers.action.model));
  assert.ok(!validRole('review',tiers.review.model));
  assert.ok(!validRole('action','unlisted'));
  assert.ok(!validRole('toString',undefined));
});

test('extra recall preserves appointments and selects dated, distinct experiences belonging to the resident',()=>{
  const minute=30000;
  const world={minute,personalAgency:'full'};
  const a={id:'agnes',spouse:'robin',memories:[]};
  const memory=(id,details={})=>({id,minute:minute-id,kind:'life',text:'Experience '+id,actorIds:[a.id],...details});
  const original=[memory(1,{missedMeeting:true})];
  const rows=[memory(1),memory(2,{text:'Experience 1'}),memory(3,{minute:minute+10}),
    memory(4,{actorIds:['robin']}),memory(5,{minute:1}),memory(6,{routineCount:10}),
    memory(7,{observation:{unchanged:true}}),memory(8,{kind:'work'}),memory(9,{text:'ó'.repeat(241)})];
  assert.equal(connectedMemories(a,world,original,rows),original);
  const audit={};
  a.memories=[memory(10),memory(11),memory(12)];
  const extended=connectedMemories(a,world,original,[...rows,memory(10),memory(13,{kind:'fieldnote'}),
    memory(14,{happening:'opening',source:'told',toldBy:'robin'}),memory(15,{happening:'gift'})],{audit});
  assert.equal(extended.length,5);
  assert.equal(audit.extraMemories.length,4);
  assert.equal(new Set(extended.map(m=>m.id)).size,5);
  assert.equal(extended.at(-1),original[0]);
  assert.ok(extended.filter(m=>!m.happening && m.kind==='life').length<=3);
  assert.ok(extended.every(m=>m.id===1 || m.id>=10));
  assert.ok(audit.extraMemories.every(k=>/^agnes:\d+$/.test(k)));
});

test('deeper goal reviews can see recent moods without exposing private thoughts or inventing evidence',()=>{
  const v=createVillage(26111,{happenings:true,interests:true,personalAgency:'full',mindRebuild:'turns'});
  const a=v.actors[0];
  a.sheet={...buildSheet(a,v.world),reviewed:true,reviewRevision:1,
    turns:[1500,10,9,8,7,6,-1].map(delta=>({minute:v.world.minute-delta,mood:'uneasy',thought:'Never forward this'}))};
  const build=options=>reviewRequest(a,v,locationsOf(v.map,v.actors),[],tiers.review.model,options);
  const deep=build({reflect:true}), simple=build({reflect:false});
  const input=p=>JSON.parse(JSON.parse(p.body).messages[0].content);
  assert.equal(input(deep).recentFeelings.length,4);
  assert.equal(input(simple).recentFeelings,undefined);
  assert.ok(!deep.body.includes('Never forward this'));
  assert.deepEqual(deep.offered,simple.offered);
  assert.equal(input(build({reflect:true,enriched:false})).recentFeelings,undefined);
});
