import test from 'node:test';
import assert from 'node:assert/strict';
import { modelUsage } from './model-usage.mjs';
import { spendingForecast } from './ai-spending.mjs';
import { readReply } from './goal-reviews.mjs';

test('prices follow provider cache conventions, model and prompt lengths, even for a refused reply',()=>{
  const input = {input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:200,cache_write_tokens:400}};
  const cost = (model,provider='openai',u=input) => modelUsage(provider,model,u)?.usd;
  assert.equal(cost('gpt-6-luna'),0.000142);
  assert.equal(cost('gpt-6.1-terra'),0.00141);
  assert.equal(cost('gpt-6-luna','anthropic'),null);
  assert.equal(cost('gpt-6-luna','openai',{...input,input_tokens:99}),undefined);
  assert.equal(cost('gpt-6-luna','openai',{...input,output_tokens:-1}),undefined);
  const haiku = 'claude-haiku-5-5';
  assert.equal(cost(haiku,'anthropic',{input_tokens:100000,output_tokens:200}),0.0101);
  assert.equal(cost(haiku,'anthropic',{input_tokens:100001,output_tokens:200}),0.0505005);
  const rep = readReply({ status:200, body:JSON.stringify({stop_reason:'refusal',
    usage:{input_tokens:800,output_tokens:100,cache_read_input_tokens:20,cache_creation_input_tokens:40}}) },'claude-sonnet-5-5');
  assert.deepEqual([rep.status,rep.tokens,rep.usd],['refused',960,0.002702]);
});

const group = (provider,model,task,fields={}) => ({provider,model,task,monthUsd:0,monthTokens:0,
  monthFallback:0,weekUsd:0,weekTokens:0,weekFallback:0,weekCalls:0,...fields});
const forecast = (groups,days=14) => spendingForecast({month:'February 2027',remaining:days*86400,groups});

test('projects only remaining time, keeps the pools separate, and excludes the Daily from model upgrade counts',()=>{
  const r = forecast([
    group('openai','gpt-6-luna','action',{monthUsd:21,monthTokens:150e6,weekUsd:10,weekTokens:75e6,weekCalls:15000}),
    group('openai','gpt-6.1-terra','action',{monthUsd:5,monthTokens:3e6,weekUsd:2.5,weekTokens:1.5e6,weekCalls:600}),
    group('openai','gpt-6.1-terra','daily',{monthUsd:2,monthTokens:1e6,weekUsd:1,weekTokens:0.5e6,weekCalls:7}),
    group('anthropic','claude-sonnet-5-5','review',{monthUsd:30,monthTokens:7e6,weekUsd:15,weekTokens:3.5e6,weekCalls:40}),
  ]);
  assert.deepEqual(r.openai.projected,{tokens:308e6,usd:55});
  assert.deepEqual([r.openai.status,r.openai.upgraded,r.openai.eligible],['watch',600,15600]);
  assert.deepEqual(r.anthropic.projected,{tokens:14e6,usd:60});
  assert.equal(r.anthropic.status,'warning');
  assert.equal(r.anthropic.upgraded,40);
  assert.equal(forecast([]).openai.projected.usd,0);
});

test('an early month uses trailing calls from the previous month, with explicit missing prices and blended rates',()=>{
  const r=forecast([
    group('openai','gpt-6-luna','menu',{weekTokens:1e6,weekFallback:1e6}),
    group('anthropic','claude-haiku-5-5','review',{weekTokens:1e6,weekFallback:1e6}),
    group('anthropic','unknown','remark',{weekTokens:30,weekFallback:30}),
  ],28);
  assert.equal(r.openai.week.blendedTokens,1e6);
  assert.deepEqual(r.openai.projected,{tokens:4e6,usd:0.44});
  assert.equal(r.openai.status,'under');
  assert.equal(r.anthropic.monthToDate.usd,0);
  assert.deepEqual(r.anthropic.projected,{tokens:4000120,usd:0.75});
  assert.equal(r.anthropic.week.unpricedTokens,30);
  assert.equal(r.anthropic.status,'partial');
});
