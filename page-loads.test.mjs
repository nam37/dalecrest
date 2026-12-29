import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { pageSection, countPageLoad } from './page-loads.mjs';

const document = { 'sec-fetch-dest': 'document', 'user-agent': 'Mozilla/5.0' };
test('the page counter ignores assets, APIs, admin, automation and speculative requests', () => {
  for (const path of ['/admin/', '/api/village', '/sitemap.xml', '/daily.js', '/admin/api/metrics']) {
    assert.equal(pageSection('GET', document, path), undefined);
  }
  assert.equal(pageSection('HEAD', document, '/'), undefined);
  for (const headers of [{ 'sec-fetch-dest': 'empty' }, { 'user-agent': 'Googlebot/2.1' },
    { 'user-agent': 'facebookexternalhit/1.1' }, { 'sec-purpose': 'prefetch;prerender' }, { purpose: 'prefetch' }]) {
    assert.equal(pageSection('GET', { ...document, ...headers }, '/'), undefined);
  }
  assert.equal(pageSection('GET', { accept: '*/*' }, '/'), undefined);
  assert.equal(pageSection('GET', { accept: 'text/html,application/xhtml+xml' }, '/daily.html'), 'Dalecrest Daily');
  assert.equal(pageSection('GET', document, '/daily/archive'), 'Daily archive');
});

test('only a completed document passes a fixed section to the counter, independent of visitor preferences', () => {
  const writes = [];
  const db = { async query(sql, args) { writes.push(args); } };
  const headers = { ...document, 'sec-gpc': '1', cookie: 'private', referer: 'https://example.org/?q=text' };
  for (const statusCode of [200, 304, 308, 400, 404, 503, null]) {
    const res = Object.assign(new EventEmitter(), { statusCode });
    countPageLoad(db, { method: 'GET', headers }, res, '/residents/robin', { kind: 'residents', id: 'robin' });
    res.emit(statusCode ? 'finish' : 'close');
  }
  assert.deepEqual(writes, [['Resident profiles'], ['Resident profiles']]);
});
