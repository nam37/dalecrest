// No per-visit rows. Only the Eastern calendar day, a fixed section and a count
// go to PostgreSQL. The live village clock has no bearing on these dates.
const today = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/New_York')::date";
const sections = new Map([
  ['/', 'Village'], ['/residents', 'Residents'], ['/chronicle', 'Chronicle'],
  ['/daily.html', 'Dalecrest Daily'], ['/daily/archive', 'Daily archive'],
  ['/requests.html', 'Help requests'], ['/following.html', 'Following'],
  ['/growth.html', 'Growth'], ['/atlas.html', 'Sandbox'], ['/development.html', 'Development'],
  ['/privacy.html', 'Privacy policy'],
]);
const records = new Map([
  ['residents', 'Resident profiles'], ['days', 'Village days'], ['households', 'Households'],
  ['moots', 'Moots'], ['promises', 'Help requests'],
]);
const names = [...new Set([...sections.values(), ...records.values()])];

export const pageLoadSchema = `
  CREATE TABLE IF NOT EXISTS dalecrest.page_loads (
    day date NOT NULL, section text NOT NULL CHECK (section IN (${names.map(s => "'" + s.replaceAll("'", "''") + "'").join(',')})),
    loads bigint NOT NULL CHECK (loads >= 0), PRIMARY KEY (day, section)
  );
  -- Mark the first day even if no pages were opened. Never invent earlier coverage.
  INSERT INTO dalecrest.page_loads(day, section, loads)
    SELECT ${today}, 'Village', 0 WHERE NOT EXISTS (SELECT FROM dalecrest.page_loads)
    ON CONFLICT DO NOTHING;`;

export function pageSection(method, headers, path, record) {
  if (method !== 'GET') return;
  const destination = headers['sec-fetch-dest'];
  if (destination ? destination !== 'document' : !/\btext\/html\b/i.test(headers.accept ?? '')) return;
  if (['sec-purpose', 'purpose', 'x-moz'].some(key => /prefetch|prerender|preview/i.test(headers[key]))) return;
  // Best effort only. A crawler that looks like a browser may still be counted.
  if (/bot\b|bot[-_/]|spider|crawler|slurp|headless|lighthouse|facebookexternalhit|googleother|google-inspectiontool|preview|uptimerobot|curl\/|wget\//i.test(headers['user-agent'])) return;
  return record ? records.get(record.kind) : sections.get(path);
}

export function countPageLoad(db, req, res, path, record) {
  const section = pageSection(req.method, req.headers, path, record);
  if (!section) return;
  // Count a completed HTML response, including a browser revalidating its copy.
  // Never delay a page or a simulation tick for a statistics write.
  res.once('finish', () => {
    if (res.statusCode !== 200 && res.statusCode !== 304) return;
    void db.query(`INSERT INTO dalecrest.page_loads AS p(day, section, loads)
      VALUES (${today}, $1, 1)
      ON CONFLICT (day, section) DO UPDATE SET loads = p.loads + 1`, [section])
      .catch(() => console.error('Could not update the page counter.'));
  });
}

export async function readPageLoads(db) {
  const { rows: [report] } = await db.query(`WITH period AS (
    SELECT ${today} AS today, min(day) AS started FROM dalecrest.page_loads
  ), daily AS (
    SELECT (today - n)::text AS date, n = 0 AS partial, coalesce(sum(loads), 0) AS loads
    FROM period CROSS JOIN generate_series(0, least(13, today - started)) AS days(n)
    LEFT JOIN dalecrest.page_loads ON day = today - n
    GROUP BY today, n
  ), sections AS (
    SELECT section, coalesce(sum(loads) FILTER (WHERE day = today), 0) AS today,
      coalesce(sum(loads) FILTER (WHERE day >= today - 6), 0) AS week, sum(loads) AS total
    FROM dalecrest.page_loads CROSS JOIN period WHERE day <= today
    GROUP BY section HAVING sum(loads) > 0
  )
  SELECT started::text, (SELECT jsonb_agg(daily ORDER BY date) FROM daily) AS daily,
    coalesce((SELECT jsonb_agg(sections ORDER BY week DESC, total DESC, section) FROM sections), '[]') AS sections
  FROM period`);
  return report;
}
