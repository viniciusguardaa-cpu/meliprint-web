import pool from '../db.js';

const feedbackReasons = new Set(['no_orders','no_printer','connection','printer_setup','print_error','mobile','just_browsing','other']);

export interface ActivationEvidence {
  feedback: string | null;
  connected: boolean;
  reconnect: boolean;
  last_event: string | null;
  orders_result: string | null;
  orders_failed: string | null;
  browser_attempt: boolean;
  agent_sent: boolean;
  agent_failed: boolean;
  agent_enabled: boolean;
  agent_online: boolean;
  discovery_status: string | null;
  printers_count: number | null;
  selected_available: boolean;
}

export function diagnoseActivation(r: ActivationEvidence) {
  if (r.agent_sent) return { reason: 'spooler_accepted', source: 'observed' };
  if (r.feedback && feedbackReasons.has(r.feedback)) return { reason: r.feedback, source: 'reported' };
  if (r.last_event === 'activation_real_print_failed' || r.last_event === 'activation_test_failed') return { reason: 'print_error', source: 'observed' };
  if (r.last_event === 'activation_real_label_error' || r.last_event === 'activation_real_print_error' || r.last_event === 'activation_print_popup_blocked') return { reason: 'print_error', source: 'observed' };
  if (r.agent_failed) return { reason: 'agent_failed', source: 'observed' };
  if (r.browser_attempt) return { reason: 'unconfirmed', source: 'observed' };
  if (!r.connected) return { reason: r.reconnect ? 'reconnect' : 'not_connected', source: 'observed' };
  if (r.orders_failed === 'true' || r.last_event === 'activation_orders_error') return { reason: 'orders_error', source: 'observed' };
  if (r.agent_enabled && r.agent_online && r.discovery_status === 'ok' && r.printers_count === 0) return { reason: 'no_printer', source: 'observed' };
  if (r.agent_enabled && r.agent_online && r.discovery_status === 'ok' && !r.selected_available) return { reason: 'printer_setup', source: 'observed' };
  if (r.orders_result === 'false') return { reason: 'no_orders', source: 'observed' };
  if (r.last_event === 'activation_real_label_loaded' || r.orders_result === 'true') return { reason: 'orders_available', source: 'observed' };
  return { reason: 'unknown', source: 'unknown' };
}

/** Read-only, admin-only cohort, includes historical trials even when new telemetry is absent. */
export async function getActivationDiagnostics(days: number, offset: number) {
  const window = days === -1
    ? "AND $1::int = -1 AND u.trial_started_at >= (date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE current_setting('TimeZone')"
    : "AND ($1::int = 0 OR u.trial_started_at >= NOW() - ($1::int * INTERVAL '1 day'))";
  const result = await pool.query(`
    WITH cohort AS (
      SELECT u.id, u.nickname, u.email, u.trial_started_at
      FROM users u
      WHERE u.trial_started_at IS NOT NULL AND u.trial_started_at <= NOW() ${window}
      AND NOT EXISTS (SELECT 1 FROM analytics_events e WHERE e.user_id=u.id AND e.created_at>=u.trial_started_at AND e.event_name='activation_real_print_confirmed')
      ORDER BY u.trial_started_at DESC, u.id DESC LIMIT 51 OFFSET $2
    )
    SELECT c.*, 
      EXISTS(SELECT 1 FROM marketplace_accounts m WHERE m.user_id=c.id AND m.status='active') AS connected,
      EXISTS(SELECT 1 FROM marketplace_accounts m WHERE m.user_id=c.id AND m.status='reauth_required') AS reconnect,
      last_event.event_name AS last_event, last_event.created_at AS last_activity,
      orders.properties->>'ready' AS orders_result, orders.properties->>'failed' AS orders_failed,
      feedback.properties->>'reason' AS feedback,
      EXISTS(SELECT 1 FROM print_events p WHERE p.user_id=c.id AND p.created_at>=c.trial_started_at AND p.source='browser')
        OR EXISTS(SELECT 1 FROM analytics_events e WHERE e.user_id=c.id AND e.created_at>=c.trial_started_at AND e.event_name='activation_real_print_attempt') AS browser_attempt,
      EXISTS(SELECT 1 FROM print_queue q WHERE q.user_id=c.id AND q.created_at>=c.trial_started_at AND q.status='printed') AS agent_sent,
      EXISTS(SELECT 1 FROM print_queue q WHERE q.user_id=c.id AND q.created_at>=c.trial_started_at AND q.status='failed') AS agent_failed,
      COALESCE(a.enabled,false) AS agent_enabled,
      COALESCE(a.agent_status='online' AND a.last_heartbeat_at > NOW()-INTERVAL '90 seconds',false) AS agent_online,
      a.printer_discovery->>'status' AS discovery_status,
      CASE WHEN jsonb_typeof(a.printer_discovery->'printers')='array' THEN jsonb_array_length(a.printer_discovery->'printers') ELSE NULL END AS printers_count,
      COALESCE(a.printer_discovery->>'selectedAvailable'='true',false) AS selected_available
    FROM cohort c
    LEFT JOIN auto_print_config a ON a.user_id=c.id
    LEFT JOIN LATERAL (
      SELECT e.event_name,e.created_at FROM analytics_events e
      WHERE e.user_id=c.id AND e.created_at>=c.trial_started_at AND e.event_name IN
      ('activation_real_label_error','activation_real_print_error','activation_real_print_failed','activation_test_failed','activation_test_confirmed','activation_real_label_loaded','activation_real_print_attempt','activation_print_popup_blocked','activation_orders_error','activation_orders_result','activation_connect_clicked','activation_step_view','activation_help_clicked')
      ORDER BY e.created_at DESC,e.id DESC LIMIT 1
    ) last_event ON true
    LEFT JOIN LATERAL (
      SELECT e.properties FROM analytics_events e
      WHERE e.user_id=c.id AND e.created_at>=c.trial_started_at AND e.event_name='activation_orders_result'
      ORDER BY e.created_at DESC,e.id DESC LIMIT 1
    ) orders ON true
    LEFT JOIN LATERAL (
      SELECT e.properties FROM analytics_events e
      WHERE e.user_id=c.id AND e.created_at>=c.trial_started_at AND e.event_name='activation_feedback'
      ORDER BY e.created_at DESC,e.id DESC LIMIT 1
    ) feedback ON true
    ORDER BY c.trial_started_at DESC,c.id DESC
  `, [days, offset]);
  return {
    hasMore: result.rows.length > 50,
    users: result.rows.slice(0, 50).map(r => ({
      id: r.id, nickname: r.nickname, email: r.email, trialStartedAt: r.trial_started_at,
      lastActivity: r.last_activity, lastEvent: r.last_event, connected: r.connected,
      ...diagnoseActivation(r),
    })),
  };
}
