// Refresh only at build time. No IP address or request data leaves the server.
import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { Reader } from 'mmdb-lib';

const base = 'https://github.com/sapics/ip-location-db/releases/download/';
const directory = new URL('../.local/geo/', import.meta.url);
await mkdir(directory, { recursive: true });
async function download(path) {
  const result = await fetch(base + path, { signal: AbortSignal.timeout(30000) });
  if (!result.ok) throw new Error('Country data download returned HTTP ' + result.status);
  return result;
}

async function refresh() {
  const [data, checksum] = await Promise.all([
    download('latest/user-country.mmdb'), download('checksum/user-country.mmdb.sha256'),
  ]);
  const bytes = Buffer.from(await data.arrayBuffer());
  const digest = (await checksum.text()).trim().split(/\s+/)[0];
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Country data checksum mismatch');
  const reader = new Reader(bytes);
  if (reader.metadata.ipVersion !== 6 || reader.get('8.8.8.8')?.country?.iso_code !== 'US') {
    throw new Error('Unexpected country database format');
  }
  const temp = new URL('user-country.tmp', directory);
  await writeFile(temp, bytes);
  await rename(temp, new URL('user-country.mmdb', directory));
  console.log('Country database verified', reader.metadata.buildEpoch.toISOString());
}

try {
  await refresh();
} catch (error) {
  // A temporary outage must not block a village release. A clean build without
  // the file asks every visitor to opt in, including visitors in the US.
  console.warn('Could not refresh the country database.', error.message);
  if (!process.argv.includes('--optional')) process.exitCode = 1;
}
