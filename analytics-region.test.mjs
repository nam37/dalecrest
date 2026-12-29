import assert from 'node:assert/strict';
import test from 'node:test';
import { regionalPrivacy } from './analytics-region.mjs';
import { sitePage } from './site-pages.mjs';
import { readFile } from 'node:fs/promises';

const request = (ip, peer = '::ffff:172.18.0.5') => ({
  headers: { 'x-forwarded-for': ip, 'x-forwarded-proto': 'https' }, socket: { remoteAddress: peer },
});
const caddy = async () => [{ address: '172.18.0.5' }];
const countries = { metadata: { buildEpoch: new Date() }, get(ip) {
  if (ip === '8.8.8.8' || ip === '2001:4860:4860::8888') return { country: { iso_code: 'US' } };
  if (ip === '81.2.69.142') return { country: { iso_code: 'GB' } };
  return null;
} };

test('only a public US address forwarded by the trusted Caddy peer qualifies', async () => {
  const decide = regionalPrivacy(countries, caddy);
  for (const ip of ['8.8.8.8', '::ffff:8.8.8.8', '2001:4860:4860::8888']) assert.equal(await decide(request(ip)), 'us');
  for (const ip of ['81.2.69.142', '1.1.1.1', '8.8.8.8, 81.2.69.142', '127.0.0.1', '::1', '192.168.1.1', '', undefined]) {
    assert.equal(await decide(request(ip)), 'ask');
  }
  for (const peer of ['172.18.0.6', '127.0.0.1', '8.8.8.8']) assert.equal(await decide(request('8.8.8.8', peer)), 'ask');
  const insecure = request('8.8.8.8');
  insecure.headers['x-forwarded-proto'] = 'http';
  assert.equal(await decide(insecure), 'ask');
});

test('GPC wins even when the database is missing. Stale data or proxy errors never default to US', async () => {
  const us = request('8.8.8.8');
  const gpc = request('8.8.8.8');
  gpc.headers['sec-gpc'] = '1';
  for (const decide of [regionalPrivacy(null, caddy), regionalPrivacy(countries, async () => { throw Error(); }),
    regionalPrivacy(countries, caddy, () => Date.now() + 91 * 86400000)]) {
    assert.equal(await decide(us), 'ask');
    assert.equal(await decide(gpc), 'gpc');
  }
  assert.equal(await regionalPrivacy(countries, caddy)(gpc), 'gpc');
});

test('rendered HTML includes only the privacy mode and a permanent policy link', async () => {
  const template = await readFile('./public/privacy.html', 'utf8');
  for (const mode of ['us', 'gpc', 'ask', undefined, 'invalid']) {
    const { body, status } = await sitePage(null, new URL('https://example.org/privacy.html'), null, template,
      { GA_MEASUREMENT_ID: 'G-TEST123456', privacyMode: mode });
    assert.equal(status, 200);
    assert.match(body, /href="\/privacy.html">Privacy policy/);
    assert.match(body, /id="privacy-manage"/);
    assert.ok(body.includes('data-privacy="' + (['us','gpc'].includes(mode) ? mode : 'ask') + '"'));
    assert.doesNotMatch(body, /googletagmanager\.com|8\.8\.8\.8/);
  }
});
