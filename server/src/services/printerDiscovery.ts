export interface PrinterDiscovery {
  status: 'ok' | 'error';
  printers: string[];
  selected: string | null;
  selectedAvailable: boolean;
}

/** Old agents omit discovery. Bound and validate untrusted agent metadata. */
export function normalizePrinterDiscovery(value: unknown): PrinterDiscovery | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.status !== 'ok' && v.status !== 'error') return null;
  const printers = v.status === 'ok' && Array.isArray(v.printers)
    ? [...new Set(v.printers.filter((p): p is string => typeof p === 'string' && p.length > 0 && p.length <= 255))].slice(0, 50)
    : [];
  const selected = typeof v.selected === 'string' && v.selected.length <= 255 ? v.selected : null;
  return { status: v.status, printers, selected, selectedAvailable: v.status === 'ok' && selected !== null && printers.includes(selected) };
}
