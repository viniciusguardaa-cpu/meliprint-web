import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the pg pool before importing db functions.
// We capture queries to verify multi-tenant ownership is enforced.
const mockQuery = vi.fn();
vi.mock('../db.js', () => {
  // Re-export everything but override the pool query
  const actual = vi.importActual('../db.js');
  return actual;
});

// We can't easily mock the pool inside db.js, so instead we test the
// SQL construction by mocking pg.Pool at the module level.
vi.mock('pg', () => {
  const mPool = {
    query: mockQuery,
    connect: vi.fn(),
    on: vi.fn(),
  };
  return { default: { Pool: vi.fn(() => mPool) }, Pool: vi.fn(() => mPool) };
});

// Mock crypto to avoid ENCRYPTION_KEY requirement in dev
vi.mock('../services/crypto.js', () => ({
  encrypt: (v: string) => `enc:${v}`,
  decrypt: (v: string) => (v?.startsWith('enc:') ? v.slice(4) : v),
  isLegacyPlaintext: (v: string) => typeof v === 'string' && v.length > 0 && !v.startsWith('enc:'),
}));

describe('print queue multi-tenant ownership (SQL verification)', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('markPrintJobPrinted includes user_id in WHERE clause', async () => {
    const { markPrintJobPrinted } = await import('../db.js');
    mockQuery.mockResolvedValue({ rowCount: 1, rows: [] });

    const result = await markPrintJobPrinted(42, 100);

    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('"user_id" = $2');
    expect(sql).toContain('"id" = $1');
    expect(params).toEqual([100, 42, null]);
    expect(result).toBe(true);
  });

  it('markPrintJobPrinted passes the agent sentToPrinterAt timestamp', async () => {
    const { markPrintJobPrinted } = await import('../db.js');
    mockQuery.mockResolvedValue({ rowCount: 1, rows: [] });
    const sentAt = new Date('2026-09-17T12:00:00Z');

    await markPrintJobPrinted(42, 100, sentAt);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('sent_to_printer_at');
    expect(params).toEqual([100, 42, sentAt]);
  });

  it('markPrintJobFailed includes user_id in WHERE clause', async () => {
    const { markPrintJobFailed } = await import('../db.js');
    mockQuery.mockResolvedValue({ rowCount: 1, rows: [] });

    await markPrintJobFailed(42, 100, 'printer error');

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('"user_id" = $2');
    expect(sql).toContain('"id" = $1');
    expect(params).toEqual([100, 42, 'printer error']);
  });

  it('getPendingPrintJobs filters by user_id', async () => {
    const { getPendingPrintJobs } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [] });

    await getPendingPrintJobs(42, 10);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('"user_id" = $1');
    expect(params).toEqual([42, 10]);
  });

  it('claimPrintJobs uses FOR UPDATE SKIP LOCKED and filters by user_id', async () => {
    const { claimPrintJobs } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [] });

    await claimPrintJobs(42, 'agent-1', 5);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql).toContain('"user_id" = $1');
    expect(sql).toContain("'processing'");
    expect(params).toEqual([42, 5, 'agent-1', ['zpl'], process.env.TIKTOK_ENABLED === '1']);
  });

  it('retryFailedJob only retries failed jobs for the tenant', async () => {
    const { retryFailedJob } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [{ id: 1 }] });

    await retryFailedJob(42, 100);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('"user_id" = $2');
    expect(sql).toContain("'failed'");
    expect(params).toEqual([100, 42]);
  });

  it('getPrintQueueStats filters all counts by user_id', async () => {
    const { getPrintQueueStats } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [{ pending: 0, processing: 0, printed: 0, failed: 0 }] });

    await getPrintQueueStats(42);

    const [sql, params] = mockQuery.mock.calls[0];
    // All subqueries should filter by user_id = $1
    const matches = sql.match(/"user_id" = \$1/g);
    expect(matches?.length).toBeGreaterThanOrEqual(4);
    expect(params).toEqual([42]);
  });

  it('addPrintQueueJob uses ON CONFLICT DO NOTHING (deduplication)', async () => {
    const { addPrintQueueJob } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [{ id: 1 }] });

    await addPrintQueueJob(42, 999, 'ZPL_CONTENT');

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('ON CONFLICT');
    expect(sql).toContain('DO NOTHING');
    // Provider-aware dedup key: (user_id, provider, shipment_id), ids stored as text.
    expect(params).toEqual([42, 'mercadolivre', '999', 'ZPL_CONTENT']);
  });

  it('addPrintQueueJob accepts an explicit provider', async () => {
    const { addPrintQueueJob } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [{ id: 1 }] });

    await addPrintQueueJob(42, 'SHOPEE-SN-1', 'ZPL_CONTENT', 'shopee');

    const [sql, params] = mockQuery.mock.calls[0];
    expect(params).toEqual([42, 'shopee', 'SHOPEE-SN-1', 'ZPL_CONTENT']);
  });

  it('updateAgentHeartbeat filters by user_id', async () => {
    const { updateAgentHeartbeat } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [] });

    await updateAgentHeartbeat('agent-1', 42);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('"user_id" = $1');
    expect(params).toEqual([42, 'agent-1', null]);
  });
});

// Transport compatibility lives in agentPrintJobs: legacy responses contain rendered ZPL.
describe('PDF queue storage and format negotiation', () => {
  beforeEach(() => mockQuery.mockReset());
  it('retains the advertised native PDF format filter', async () => {
    const { claimPrintJobs } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [] });
    await claimPrintJobs(42, 'new', 5, ['zpl', 'pdf']);
    expect(mockQuery.mock.calls[0][0]).toContain('ANY($4::text[])');
    expect(mockQuery.mock.calls[0][1]).toEqual([42, 5, 'new', ['zpl', 'pdf'], process.env.TIKTOK_ENABLED === '1']);
  });
  it('stores base64 PDF with owner, account and activation guards', async () => {
    const { addPdfPrintQueueJob } = await import('../db.js');
    mockQuery.mockResolvedValue({ rows: [{ id: 1 }] });
    const pdf = Buffer.from('%PDF-1.4');
    await addPdfPrintQueueJob(42, 'SN1', pdf, 'shopee', { accountId: 7, generation: 'epoch' });
    expect(mockQuery.mock.calls[0][0]).toContain("'pdf', 'pending'");
    expect(mockQuery.mock.calls[0][0]).toContain('ON CONFLICT');
    expect(mockQuery.mock.calls[0][1]).toEqual([42, 'shopee', 'SN1', pdf.toString('base64'), 7, 'epoch']);
  });
});

it('never retries any existing arrangement attempt, including failed rows', async () => {
  const { claimArrangeAttempt } = await import('../db.js');
  mockQuery.mockReset(); mockQuery.mockResolvedValue({ rows: [] });
  expect(await claimArrangeAttempt(1, 'A', 'P1', 'dropoff')).toBe(false);
  expect(mockQuery).toHaveBeenCalledTimes(1);
  expect(mockQuery.mock.calls[0][0]).not.toContain('UPDATE');
});
