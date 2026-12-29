import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Reader } from 'mmdb-lib';

const database = new URL('./.local/geo/user-country.mmdb', import.meta.url);
const maxAge = 90 * 86400000;

export async function localCountries() {
  try {
    return new Reader(await readFile(database));
  } catch {
    console.warn('Country database unavailable. Analytics requires opt-in everywhere.');
    return null;
  }
}

// Only the Caddy container on the private Docker network may supply a client
// address. Caddy overwrites X-Forwarded-For on this single-hop deployment.
function address(value) {
  if (!isIP(value) || value.includes('%')) return null;
  return ipaddr.process(value);
}

export function regionalPrivacy(countries, resolve = lookup, now = Date.now) {
  let refreshAt = 0, proxy;
  return async ({ headers, socket }) => {
    if (headers['sec-gpc']?.split(',').some(value => value.trim() === '1')) return 'gpc';
    try {
      const age = now() - countries?.metadata.buildEpoch;
      if (!(age >= 0 && age <= maxAge)) return 'ask';
      const peer = address(socket.remoteAddress);
      const client = address(headers['x-forwarded-for']);
      if (!peer || !['private', 'uniqueLocal'].includes(peer.range()) ||
          headers['x-forwarded-proto'] !== 'https' || client?.range() !== 'unicast') return 'ask';
      if (now() >= refreshAt) {
        refreshAt = now() + 60000;
        proxy = resolve('caddy', { all: true }).then(rows => rows.map(row => address(row.address)?.toString()))
          .catch(() => []);
      }
      if (!(await proxy).includes(peer.toString())) return 'ask';
      return countries.get(client.toString())?.country?.iso_code === 'US' ? 'us' : 'ask';
    } catch {
      return 'ask';
    }
  };
}
