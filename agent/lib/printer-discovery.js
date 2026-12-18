// Report only installed queue names and the locally selected queue. Never
// print or choose a different physical destination automatically.
export async function discoverPrinters(adapter, printerName) {
  try {
    const printers = await adapter.listPrinters({ strict: true });
    return { status: 'ok', printers: [...new Set(printers)].slice(0, 50),
      selected: printerName || null, selectedAvailable: printerName ? printers.includes(printerName) : false };
  } catch {
    return { status: 'error', printers: [], selected: printerName || null, selectedAvailable: false };
  }
}
