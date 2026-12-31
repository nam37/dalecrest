import { modelUsage } from './model-usage.mjs';
import { tiers } from './deliberation.mjs';

// Costs already recorded on replies always win. For old rows and unsettled
// reservations we know the total, but not the input/output/cache split.
// Approximate it from December's Dalecrest samples. Price per 10,000 tokens
// so an aggregate is never priced as a single long-context prompt.
function blendedRate(provider, model, task) {
  const sample = provider === 'anthropic'
    ? { input_tokens:7800, output_tokens:2200 }
    : task === 'menu'
      ? { input_tokens:10000, output_tokens:0, input_tokens_details:{ cache_write_tokens:3500 } }
      : { input_tokens:9670, output_tokens:330, input_tokens_details:{ cache_write_tokens:9650 } };
  const usd = modelUsage(provider, model, sample)?.usd;
  return usd == null ? null : usd / 10000;
}

const empty = () => ({ tokens:0, usd:0, blendedTokens:0, unpricedTokens:0 });
const cents = amount => Math.round((amount + Number.EPSILON * Math.max(1,amount)) * 100) / 100;

export function spendingForecast({ month, remaining, groups }) {
  const result = { month, paceDays:7, target:50, warning:60 };
  for (const provider of ['openai','anthropic']) {
    const monthToDate = empty(), week = empty();
    let upgraded = 0, eligible = 0;
    for (const g of groups) {
      if (g.provider !== provider) continue;
      const rate = blendedRate(provider, g.model, g.task);
      for (const [key, totals] of [['month',monthToDate], ['week',week]]) {
        const fallback = g[key + 'Fallback'];
        totals.tokens += g[key + 'Tokens'];
        totals.usd += g[key + 'Usd'] + fallback * (rate ?? 0);
        if (rate == null) totals.unpricedTokens += fallback;
        else totals.blendedTokens += fallback;
      }
      if (g.task === 'action' || g.task === 'review') {
        eligible += g.weekCalls;
        if (g.model === tiers[g.task].model) upgraded += g.weekCalls;
      }
    }
    const ratio = remaining / (7 * 86400);
    const tokens = Math.round(monthToDate.tokens + week.tokens * ratio);
    const usd = cents(monthToDate.usd + week.usd * ratio);
    const partial = monthToDate.unpricedTokens > 0 || week.unpricedTokens > 0;
    const status = usd >= result.warning ? 'warning' : partial ? 'partial' : usd >= result.target ? 'watch' : 'under';
    monthToDate.usd = cents(monthToDate.usd);
    week.usd = cents(week.usd);
    result[provider] = { monthToDate, week, projected:{tokens,usd}, status, partial, upgraded, eligible };
  }
  return result;
}

// Real elapsed time only, including the shorter/longer month at a DST change.
// An early-month report can still see the preceding month's last seven days.
// Only grouped counts, model IDs and prices leave PostgreSQL.
export async function readAiSpending(db, timeZone='America/New_York') {
  const range = `WHERE requested_at >= (SELECT least(first_day,week_start) FROM bounds)
    AND requested_at <= now() AND token_charge IS NOT NULL`;
  // These two occasional jobs predate the model column. Their requests put
  // model first. An absent or malformed model is surfaced as unpriced.
  const jobModel = `substring(left(request_body,160) from '^\\s*\\{\\s*"model"\\s*:\\s*"([a-zA-Z0-9._-]+)"')`;
  const { rows:[data] } = await db.query(`WITH calendar AS (
    SELECT date_trunc('month', now() AT TIME ZONE $1) AS local_month
  ), bounds AS (
    SELECT local_month AT TIME ZONE $1 AS first_day, now()-interval '168 hours' AS week_start,
      (local_month+interval '1 month') AT TIME ZONE $1 AS next_month,
      to_char(local_month,'FMMonth YYYY') AS month FROM calendar
  ), charges AS (
    SELECT 'openai' AS provider, model, CASE WHEN endpoint='https://api.openai.com/v1/responses'
      THEN 'action' ELSE 'menu' END AS task, requested_at, token_charge, estimated_usd
      FROM dalecrest.decision_traces ${range}
    UNION ALL SELECT 'anthropic', model, 'review', requested_at, token_charge, estimated_usd FROM dalecrest.goal_reviews ${range}
    UNION ALL SELECT 'anthropic', ${jobModel}, 'remark', requested_at, token_charge, NULL FROM dalecrest.remarks ${range}
    UNION ALL SELECT 'anthropic', ${jobModel}, 'song', requested_at, token_charge, NULL FROM dalecrest.song_drafts ${range}
    UNION ALL SELECT 'anthropic', model, 'civic', requested_at, token_charge, NULL FROM dalecrest.civic_accounts ${range}
    -- Before per-call model logging, the Daily recorded its editor on the
    -- published edition. Only that successful attempt can inherit the model.
    UNION ALL SELECT u.provider, coalesce(u.model,e.model), 'daily', u.requested_at, u.token_charge, u.estimated_usd
      FROM dalecrest.daily_model_usage u LEFT JOIN dalecrest.daily_editions e
        ON u.model IS NULL AND u.day=e.day AND u.attempt=e.attempts AND e.edition IS NOT NULL
        AND u.requested_at <= e.published_at AND u.provider=coalesce(e.editor_provider,'anthropic')
      ${range}
  ), grouped AS (
    SELECT provider, model, task,
      coalesce(sum(token_charge) FILTER (WHERE requested_at>=first_day),0) AS "monthTokens",
      coalesce(sum(estimated_usd) FILTER (WHERE requested_at>=first_day),0) AS "monthUsd",
      coalesce(sum(token_charge) FILTER (WHERE requested_at>=first_day AND estimated_usd IS NULL),0) AS "monthFallback",
      coalesce(sum(token_charge) FILTER (WHERE requested_at>week_start),0) AS "weekTokens",
      coalesce(sum(estimated_usd) FILTER (WHERE requested_at>week_start),0) AS "weekUsd",
      coalesce(sum(token_charge) FILTER (WHERE requested_at>week_start AND estimated_usd IS NULL),0) AS "weekFallback",
      count(*) FILTER (WHERE requested_at>week_start) AS "weekCalls"
    FROM charges CROSS JOIN bounds GROUP BY provider, model, task
  )
  SELECT month, extract(epoch FROM next_month-now())::float8 AS remaining,
    coalesce((SELECT jsonb_agg(grouped) FROM grouped),'[]'::jsonb) AS groups FROM bounds`,[timeZone]);
  return spendingForecast(data);
}
