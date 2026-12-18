import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoverPrinters } from '../lib/printer-discovery.js';

test('reports local queues and only the explicitly configured printer', async () => {
  const adapter = { listPrinters: async () => ['Office', 'Zebra', 'Zebra'] };
  assert.deepEqual(await discoverPrinters(adapter, 'Zebra'), { status: 'ok', printers: ['Office', 'Zebra'], selected: 'Zebra', selectedAvailable: true });
  assert.equal((await discoverPrinters(adapter, 'Missing')).selectedAvailable, false);
  assert.equal((await discoverPrinters(adapter, null)).selectedAvailable, false);
});
test('distinguishes no queues from a driver enumeration failure', async () => {
  assert.deepEqual(await discoverPrinters({ listPrinters: async () => [] }, null), { status: 'ok', printers: [], selected: null, selectedAvailable: false });
  assert.equal((await discoverPrinters({ listPrinters: async () => { throw Error('service down'); } }, null)).status, 'error');
});
