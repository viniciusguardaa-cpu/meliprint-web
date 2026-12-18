import { Router, Request, Response } from 'express';
import { requireAdmin, safeEqual, adminCredentialVersion, validBrowserOrigin } from '../middleware/adminAuth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import pool, {
  getAllSubscribers,
  getAdminStats,
  getAdminUserDetail,
  getAdminTimeseries,
  getFreeAccessList,
  addFreeAccess,
  removeFreeAccess,
  getAgentStatusCounts,
  getUserById,
  setUserBlocked,
  grantUserTrialDays
} from '../db.js';
import { getActivationDiagnostics } from '../services/activationDiagnostics.js';
import { getGrowthMetrics } from '../services/analytics.js';
import { listPartnersWithMetrics, createPartner, updatePartner, rotatePartnerKey, setPartnerPassword, deletePartner, normalizeRefCode, normalizeUsername, parseTerms, partnerLink, validPassword } from '../services/partners.js';
import { getExperimentResults } from '../services/pricing.js';

const router = Router();

// Browser admin login uses a separate server-side session (never a JS-readable token).
router.post('/login', authLimiter, (req: Request, res: Response) => {
  if (!validBrowserOrigin(req)) return res.status(403).json({ error: 'Invalid origin' });
  const expectedUser = process.env.ADMIN_USERNAME;
  const expectedPass = process.env.ADMIN_PASSWORD;
  const version = adminCredentialVersion();
  if (!expectedUser || !expectedPass || !version) {
    return res.status(503).json({ error: 'Login de admin não configurado' });
  }
  const { username, password } = req.body || {};
  if (!safeEqual(String(username ?? ''), expectedUser) || !safeEqual(String(password ?? ''), expectedPass)) {
    return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  }
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Erro ao iniciar sessão' });
    req.session.adminCredentialVersion = version;
    req.session.save((saveErr) => {
      if (saveErr) return res.status(500).json({ error: 'Erro ao salvar sessão' });
      res.json({ ok: true });
    });
  });
});

router.post('/logout', (req: Request, res: Response) => {
  if (!validBrowserOrigin(req)) return res.status(403).json({ error: 'Invalid origin' });
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: 'Erro ao sair' });
    res.clearCookie('labelgo.admin.sid', { path: '/api/admin', secure: process.env.NODE_ENV === 'production', sameSite: 'strict' });
    res.json({ ok: true });
  });
});

router.use(requireAdmin);

router.get('/session', (_req: Request, res: Response) => res.json({ ok: true }));

router.get('/subscribers', async (_req: Request, res: Response) => {
  try {
    const subscribers = await getAllSubscribers();
    res.json({ subscribers });
  } catch (error) {
    console.error('Error fetching subscribers:', error);
    res.status(500).json({ error: 'Failed to fetch subscribers' });
  }
});

router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await getAdminStats();
    const agents = await getAgentStatusCounts();

    // MRR breakdown by plan — PAID only: trialing and free-access courtesy
    // accounts are excluded (trials are not revenue).
    const mrrByPlan = await pool.query(`
      SELECT
        s."plan_id",
        p."name" AS plan_name,
        COUNT(*) AS subscription_count,
        COALESCE(SUM(s."contracted_amount"), 0) AS mrr
      FROM "subscriptions" s
      JOIN "users" u ON u."id" = s."user_id"
      LEFT JOIN "plans" p ON p."id" = s."plan_id"
      WHERE s."status" IN ('authorized', 'active')
        AND s."plan_id" IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM "free_access" f WHERE LOWER(f."email") = LOWER(u."email")
        )
      GROUP BY s."plan_id", p."name"
      ORDER BY mrr DESC
    `);

    // Trial stats
    const trials = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE "status" = 'trialing') AS active_trials,
        COUNT(*) FILTER (WHERE "status" = 'trial_expired') AS expired_trials,
        COUNT(*) FILTER (WHERE "status" = 'trialing' AND "trial_ends_at" < CURRENT_TIMESTAMP + INTERVAL '1 day') AS trials_expiring_24h
      FROM "subscriptions"
    `);

    res.json({
      totalUsers: Number(stats.total_users),
      activeSubscriptions: Number(stats.active_subscriptions),
      mrr: Number(stats.mrr),
      cancelledSubscriptions: Number(stats.cancelled_subscriptions),
      agentsOnline: Number(agents.online),
      agentsOffline: Number(agents.offline),
      mrrByPlan: mrrByPlan.rows.map((r: any) => ({
        planId: r.plan_id,
        planName: r.plan_name,
        count: Number(r.subscription_count),
        mrr: Number(r.mrr),
      })),
      trials: {
        active: Number(trials.rows[0].active_trials),
        expired: Number(trials.rows[0].expired_trials),
        expiring24h: Number(trials.rows[0].trials_expiring_24h),
      }
    });
  } catch (error) {
    console.error('Error fetching admin stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Revenue goals are persisted separately from billing data; editing a goal never
// changes subscriptions or the MRR calculation. Only authenticated admins reach
// these routes (router.use(requireAdmin) above).
router.get('/mrr-goals', async (_req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT "achievable_cents", "ideal_cents" FROM "admin_mrr_goals" WHERE "id" = 1`
    );
    if (!rows[0]) return res.status(503).json({ error: 'Metas ainda não configuradas' });
    res.json({ achievable: Number(rows[0].achievable_cents) / 100, ideal: Number(rows[0].ideal_cents) / 100 });
  } catch (error) {
    console.error('Error fetching MRR goals:', error);
    res.status(500).json({ error: 'Falha ao carregar metas' });
  }
});

router.put('/mrr-goals', async (req: Request, res: Response) => {
  // Accept whole BRL values in the UI; enforce the ordering on both API and DB.
  const achievable = req.body?.achievable;
  const ideal = req.body?.ideal;
  if (!Number.isSafeInteger(achievable) || !Number.isSafeInteger(ideal) ||
      achievable < 1 || ideal <= achievable || ideal > 1000000000) {
    return res.status(400).json({ error: 'Informe metas inteiras positivas, com a ideal maior que a alcançável.' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE "admin_mrr_goals" SET "achievable_cents" = $1, "ideal_cents" = $2,
        "updated_at" = CURRENT_TIMESTAMP WHERE "id" = 1
       RETURNING "achievable_cents", "ideal_cents"`,
      [achievable * 100, ideal * 100]
    );
    if (!rows[0]) return res.status(503).json({ error: 'Metas ainda não configuradas' });
    res.json({ achievable: Number(rows[0].achievable_cents) / 100, ideal: Number(rows[0].ideal_cents) / 100 });
  } catch (error) {
    console.error('Error saving MRR goals:', error);
    res.status(500).json({ error: 'Falha ao salvar metas' });
  }
});

// Daily signups/prints/cancellations + period totals for the charts.
router.get('/timeseries', async (req: Request, res: Response) => {
  try {
    const days = Number(req.query.days) || 30;
    res.json(await getAdminTimeseries(days));
  } catch (error) {
    console.error('Error fetching admin timeseries:', error);
    res.status(500).json({ error: 'Failed to fetch timeseries' });
  }
});

// Full detail of a single client: identity, subscriptions, usage, agent, UTM.
router.get('/users/:id', async (req: Request, res: Response) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  try {
    const detail = await getAdminUserDetail(userId);
    if (!detail.user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(detail);
  } catch (error) {
    console.error('Error fetching user detail:', error);
    res.status(500).json({ error: 'Failed to fetch user detail' });
  }
});

// Suspend / reactivate a client account.
router.post('/users/:id/block', async (req: Request, res: Response) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  try {
    const updated = await setUserBlocked(userId, true);
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true, blockedAt: updated.blocked_at });
  } catch (error) {
    console.error('Error blocking user:', error);
    res.status(500).json({ error: 'Failed to block user' });
  }
});

router.post('/users/:id/unblock', async (req: Request, res: Response) => {
  const userId = Number(req.params.id);
  if (!Number.isFinite(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  try {
    const updated = await setUserBlocked(userId, false);
    if (!updated) return res.status(404).json({ error: 'User not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Error unblocking user:', error);
    res.status(500).json({ error: 'Failed to unblock user' });
  }
});

// Grant or extend a trial by N days (admin override — bypasses the
// one-trial-per-account rule on purpose).
router.post('/users/:id/extend-trial', async (req: Request, res: Response) => {
  const userId = Number(req.params.id);
  const days = Number(req.body?.days);
  if (!Number.isFinite(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    return res.status(400).json({ error: 'days must be between 1 and 365' });
  }
  try {
    if (!(await getUserById(userId))) {
      return res.status(404).json({ error: 'User not found' });
    }
    const { subscription, created } = await grantUserTrialDays(userId, Math.floor(days));
    res.json({ ok: true, created, trialEndsAt: subscription.trial_ends_at });
  } catch (error) {
    console.error('Error extending trial:', error);
    res.status(500).json({ error: 'Failed to extend trial' });
  }
});

// Growth metrics: funnel, abandonment, top pages, UTM performance.
// ?days=N limits the event window (-1 = today in São Paulo, 0 = all time, default 30).
router.get('/growth', async (req: Request, res: Response) => {
  try {
    const days = req.query.days === '-1' ? -1 : req.query.days === undefined ? 30 : Math.max(0, Number(req.query.days) || 0);
    const metrics = await getGrowthMetrics(days);
    res.json(metrics);
  } catch (error) {
    console.error('Error fetching growth metrics:', error);
    res.status(500).json({ error: 'Failed to fetch growth metrics' });
  }
});

// Individual trial diagnostics: no tokens, order IDs or printer names.
router.get('/activation-diagnostics', async (req: Request, res: Response) => {
  const days = Number(req.query.days ?? 30);
  const offset = Number(req.query.offset ?? 0);
  if (![-1, 0, 7, 30, 90].includes(days) || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000) {
    return res.status(400).json({ error: 'Invalid period or offset' });
  }
  try {
    res.json(await getActivationDiagnostics(days, offset));
  } catch (error) {
    console.error('Failed to fetch activation diagnostics:', error);
    res.status(500).json({ error: 'Failed to fetch activation diagnostics' });
  }
});

// Pricing experiment results
router.get('/experiments/:id', async (req: Request, res: Response) => {
  try {
    const experimentId = Number(req.params.id);
    if (!Number.isFinite(experimentId)) {
      return res.status(400).json({ error: 'Invalid experiment id' });
    }
    const results = await getExperimentResults(experimentId);
    res.json({ results });
  } catch (error) {
    console.error('Error fetching experiment results:', error);
    res.status(500).json({ error: 'Failed to fetch experiment results' });
  }
});

router.get('/partners', async (_req: Request, res: Response) => {
  try {
    res.json({ partners: await listPartnersWithMetrics() });
  } catch (error) {
    console.error('Error fetching partners:', error);
    res.status(500).json({ error: 'Failed to fetch partners' });
  }
});

// The access key and a generated initial password are returned ONCE here (and
// on rotate/reset); only their hashes are stored. Username defaults to the ref
// code; an empty password field means "generate one".
router.post('/partners', async (req: Request, res: Response) => {
  try {
    const name = String(req.body?.name ?? '').trim().slice(0, 255);
    const refCode = normalizeRefCode(req.body?.ref_code);
    if (!name) return res.status(400).json({ error: 'Nome é obrigatório' });
    if (!refCode) return res.status(400).json({ error: 'Código inválido (3-40 caracteres: a-z, 0-9, - ou _)' });
    const username = req.body?.username === undefined || req.body?.username === null || String(req.body.username).trim() === ''
      ? refCode
      : normalizeUsername(req.body.username);
    if (!username) return res.status(400).json({ error: 'Usuário inválido (3-40 caracteres: a-z, 0-9, ., - ou _)' });
    const password = String(req.body?.password ?? '').trim() || null;
    if (password && !validPassword(password)) return res.status(400).json({ error: 'A senha precisa de pelo menos 8 caracteres' });
    const terms = parseTerms(req.body || {});
    if (terms.error) return res.status(400).json({ error: terms.error });
    const email = String(req.body?.contact_email ?? '').trim().slice(0, 255) || null;
    const { partner, accessKey, generatedPassword } = await createPartner({ name, contact_email: email, ref_code: refCode, pct: terms.pct, months: terms.months, username, password });
    res.json({
      partner: { id: partner.id, name: partner.name, ref_code: partner.ref_code, username, link: partnerLink(partner.ref_code) },
      access_key: accessKey,
      initial_password: generatedPassword,
    });
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ error: 'Esse código ou usuário já existe' });
    console.error('Error creating partner:', error);
    res.status(500).json({ error: 'Failed to create partner' });
  }
});

router.patch('/partners/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    const terms = parseTerms(req.body || {});
    if (terms.error) return res.status(400).json({ error: terms.error });
    const b = req.body || {};
    const username = b.username === undefined ? undefined : normalizeUsername(b.username);
    if (b.username !== undefined && b.username !== null && String(b.username).trim() !== '' && !username) {
      return res.status(400).json({ error: 'Usuário inválido (3-40 caracteres: a-z, 0-9, ., - ou _)' });
    }
    const updated = await updatePartner(id, {
      name: b.name !== undefined ? String(b.name).trim().slice(0, 255) || undefined : undefined,
      username,
      contact_email: b.contact_email !== undefined ? (String(b.contact_email ?? '').trim().slice(0, 255) || null) : undefined,
      pct: terms.pct,
      months: terms.months,
      is_active: typeof b.is_active === 'boolean' ? b.is_active : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Partner not found or nothing to update' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Error updating partner:', error);
    res.status(500).json({ error: 'Failed to update partner' });
  }
});

router.post('/partners/:id/rotate-key', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    const accessKey = await rotatePartnerKey(id);
    if (!accessKey) return res.status(404).json({ error: 'Partner not found' });
    res.json({ access_key: accessKey });
  } catch (error) {
    console.error('Error rotating partner key:', error);
    res.status(500).json({ error: 'Failed to rotate key' });
  }
});

// The new password is returned ONCE here; only its hash is stored. Legacy
// partners without a username get their ref_code as the username, so the reset
// actually enables the usuario+senha login for them.
router.post('/partners/:id/reset-password', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    const reset = await setPartnerPassword(id);
    if (!reset) return res.status(404).json({ error: 'Partner not found' });
    res.json({ password: reset.password, username: reset.username });
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ error: 'O código do link já é o usuário de outro parceiro. Defina um usuário diferente antes.' });
    console.error('Error resetting partner password:', error);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// Hard delete: removes the partner for good. Clicks and referrals cascade
// (ON DELETE CASCADE), freeing the ref_code and username for reuse.
router.delete('/partners/:id', async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
    const deleted = await deletePartner(id);
    if (!deleted) return res.status(404).json({ error: 'Partner not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Error deleting partner:', error);
    res.status(500).json({ error: 'Failed to delete partner' });
  }
});

router.get('/free-access', async (_req: Request, res: Response) => {
  try {
    const list = await getFreeAccessList();
    res.json({ freeAccess: list });
  } catch (error) {
    console.error('Error fetching free access list:', error);
    res.status(500).json({ error: 'Failed to fetch free access list' });
  }
});

router.post('/free-access', async (req: Request, res: Response) => {
  const { email, note } = req.body;

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'Email inválido' });
  }

  try {
    const entry = await addFreeAccess(email, note);
    res.json({ success: true, entry });
  } catch (error) {
    console.error('Error adding free access:', error);
    res.status(500).json({ error: 'Failed to add free access' });
  }
});

router.delete('/free-access/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);

  if (!Number.isFinite(id)) {
    return res.status(400).json({ error: 'ID inválido' });
  }

  try {
    await removeFreeAccess(id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error removing free access:', error);
    res.status(500).json({ error: 'Failed to remove free access' });
  }
});

export default router;
