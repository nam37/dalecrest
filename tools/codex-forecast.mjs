// Offline only. Price simulated prompts using aggregate live measurements.
// Never use Codex session overhead or subscription token counts as API usage.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { modelUsage } from '../model-usage.mjs';
import { actionModel, reviewModel, tiers } from '../deliberation.mjs';

const round = n => Math.round(n*1e6)/1e6;
const base = { action:actionModel, review:reviewModel };
const provider = { action:'openai', review:'anthropic' };

function measure(turns, calibration, kind, model) {
  const rows=turns.filter(t=>t.kind===kind && t.apiModel===model);
  if (!rows.length) return { calls:0,tokens:0,usd:0 };
  const c=calibration[kind];
  assert.ok(c.input>0 && c.output>0 && c.inBytes>0 && c.outBytes>0,'Missing live calibration');
  // Apply the price per call. Pricing the whole run as one
  // request would inadvertently trigger the long-context rates.
  let tokens=0,usd=0;
  for (const row of rows) {
    assert.ok(row.requestBytes>0 && row.answerBytes>0,'Replay with API measurement enabled');
    const input=Math.round(row.requestBytes*c.input/c.inBytes);
    const output=Math.round(row.answerBytes*c.output/c.outBytes);
    const read=Math.round(input*c.reads/c.input), write=Math.round(input*c.writes/c.input);
    const cost=modelUsage(provider[kind],model,{
      input_tokens:input,output_tokens:output,
      ...(kind==='action' ? {input_tokens_details:{cached_tokens:read,cache_write_tokens:write}}
        : {cache_read_input_tokens:read,cache_creation_input_tokens:write}) });
    assert.ok(cost && cost.usd!=null,'Could not price this model');
    tokens+=cost.input+cost.output;
    usd+=cost.usd;
  }
  return { calls:rows.length,tokens,usd:round(usd) };
}

export function forecastTrial(report, calibration, { days=31, actionCalls, reviewCalls }={}) {
  assert.ok(Number.isInteger(days) && days>=28 && days<=31);
  const out={ days };
  for (const kind of ['action','review']) {
    const lane=provider[kind], tier=tiers[kind], info=calibration[kind];
    const low=measure(report.turns,calibration,kind,base[kind]);
    const high=measure(report.turns,calibration,kind,tier.model);
    const calls=report.turns.filter(t=>t.kind===kind).length;
    assert.ok(calls===low.calls+high.calls && low.calls>0,'Use a measured trial with both action and review samples');
    const perDay=(kind==='action'?actionCalls:reviewCalls) ?? info.callsPerDay;
    assert.ok(Number.isFinite(perDay) && perDay>=0);
    // A fresh deployment may inherit an hour of base-model requests. Do
    // not extrapolate that temporary opportunity for upgrades all month.
    const share=Math.min(high.calls/calls,1/tier.every);
    const premium=high.calls ? Math.min(share*perDay,tier.daily*high.calls/high.tokens) : 0;
    const highTokens=premium ? high.tokens*premium/high.calls : 0;
    const remaining=kind==='review' ? report.overview.openingReviews.dailyBudget-highTokens : Infinity;
    const lowTokens=Math.min(Math.max(0,remaining), (perDay-premium)*low.tokens/low.calls);
    const dailyCost=lowTokens*low.usd/low.tokens+(highTokens ? highTokens*high.usd/high.tokens : 0);
    const monthTokens=(highTokens+lowTokens+info.otherTokensPerDay)*days;
    const monthUsd=(dailyCost+info.otherUsdPerDay)*days;
    assert.ok(Number.isFinite(monthTokens) && Number.isFinite(monthUsd));
    out[lane]={ models:{[base[kind]]:low,[tier.model]:high},
      trial:{calls,tokens:low.tokens+high.tokens,usd:round(low.usd+high.usd)},
      monthly:{ tokens:Math.round(monthTokens), usd:round(monthUsd), upgradedTokens:Math.round(highTokens*days) } };
  }
  return out;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const read=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const [report,calibration,days='31']=process.argv.slice(2);
  console.log(JSON.stringify(forecastTrial(read(report),read(calibration),{days:Number(days)}),null,2));
}
