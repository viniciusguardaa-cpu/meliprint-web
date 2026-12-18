import { describe, expect, it } from 'vitest';
import { normalizePrinterDiscovery } from '../services/printerDiscovery.js';
import { diagnoseActivation, type ActivationEvidence } from '../services/activationDiagnostics.js';

const base: ActivationEvidence = { feedback: null, connected: true, reconnect: false, last_event: null, orders_result: null, orders_failed: null, browser_attempt: false, agent_sent: false, agent_failed: false, agent_enabled: false, agent_online: false, discovery_status: null, printers_count: null, selected_available: false };
describe('activation diagnostics', () => {
  it('distinguishes explicit feedback from missing data', () => {
    expect(diagnoseActivation(base)).toEqual({ reason: 'unknown', source: 'unknown' });
    expect(diagnoseActivation({...base, feedback:'mobile'})).toEqual({reason:'mobile',source:'reported'});
  });
  it('never treats an offline agent as proof of no printer', () => {
    const data = {...base, agent_enabled:true, discovery_status:'ok', printers_count:0};
    expect(diagnoseActivation(data).reason).toBe('unknown');
    expect(diagnoseActivation({...data,agent_online:true}).reason).toBe('no_printer');
  });
  it('distinguishes an attempted print, a spooler receipt and a customer report', () => {
    expect(diagnoseActivation({...base,browser_attempt:true}).reason).toBe('unconfirmed');
    expect(diagnoseActivation({...base,agent_sent:true,feedback:'no_printer'}).reason).toBe('spooler_accepted');
    expect(diagnoseActivation({...base,last_event:'activation_test_failed'})).toEqual({reason:'print_error',source:'observed'});
  });
  it('preserves sync failure rather than assuming no orders', () => {
    expect(diagnoseActivation({...base,orders_result:'false',orders_failed:'true'}).reason).toBe('orders_error');
    expect(diagnoseActivation({...base,orders_result:'false'}).reason).toBe('no_orders');
  });
});
describe('agent discovery input', () => {
  it('accepts old agents without discovery data and ignores invalid status', () => {
    expect(normalizePrinterDiscovery(undefined)).toBeNull();
    expect(normalizePrinterDiscovery({status:'x'})).toBeNull();
  });
  it('deduplicates and validates names and recalculates availability', () => {
    expect(normalizePrinterDiscovery({status:'ok',printers:['Zebra','Zebra',null,3,''],selected:'Missing',selectedAvailable:true})).toEqual({status:'ok',printers:['Zebra'],selected:'Missing',selectedAvailable:false});
  });
});
