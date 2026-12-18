import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';

interface Diagnostic {
  id: number; nickname: string | null; email: string | null; trialStartedAt: string;
  lastActivity: string | null; reason: string; source: 'reported' | 'observed' | 'unknown';
  connected: boolean;
}

const labels: Record<string, string> = {
  no_orders: 'Sem pedidos prontos', no_printer: 'Sem impressora disponível', connection: 'Dificuldade na conexão',
  printer_setup: 'Dificuldade na configuração da impressora', print_error: 'Erro na impressão', mobile: 'Está usando celular',
  just_browsing: 'Só conhecendo o sistema', other: 'Outro motivo informado', spooler_accepted: 'Enviou ao spooler; saída física não verificada',
  agent_failed: 'Falha na impressão automática', unconfirmed: 'Tentou imprimir, sem confirmação',
  reconnect: 'Loja precisa ser reconectada', not_connected: 'Nenhuma loja conectada',
  orders_error: 'Falha ao consultar pedidos', orders_available: 'Pedidos disponíveis, sem tentativa confirmada',
  unknown: 'Motivo desconhecido',
};

export default function AdminActivationDiagnostics({ days, onOpenUser }: { days: number; onOpenUser?: (id: number) => void }) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ users: Diagnostic[]; hasMore: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => { setOffset(0); }, [days]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(false);
    fetch(`/api/admin/activation-diagnostics?days=${days}&offset=${offset}`, { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error('Falha'); return r.json(); })
      .then(d => { if (!controller.signal.aborted) setData(d); })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [days, offset, retry]);
  const fmt = (date: string | null) => date ? new Date(date).toLocaleString('pt-BR') : '—';
  return <section className="mb-6 border border-border rounded-xl p-4">
    <h3 className="font-bold text-foreground">Diagnóstico individual de ativação</h3>
    <p className="text-xs text-muted-foreground mt-1 mb-4">Trials sem confirmação de impressão pelo usuário. Motivo informado é a resposta do cliente; sinal observado indica uma possível barreira, não uma conclusão.</p>
    {loading ? <p className="text-sm">Carregando clientes…</p> : error ? <Button variant="outline" onClick={() => setRetry(v => v + 1)}>Tentar carregar novamente</Button> : data && <>
      {data.users.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum cliente nesta página.</p> :
        <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[650px]">
          <thead className="text-xs text-muted-foreground"><tr><th className="py-2">Cliente</th><th>Trial iniciado</th><th>Último sinal</th><th>Possível motivo / situação</th></tr></thead>
          <tbody>{data.users.map(u => <tr key={u.id} className="border-t border-border">
            <td className="py-3 pr-3">{onOpenUser ? <button className="font-semibold text-primary hover:underline" onClick={() => onOpenUser(u.id)}>{u.nickname || `Cliente #${u.id}`}</button> : <p className="font-semibold">{u.nickname || `Cliente #${u.id}`}</p>}<p className="text-xs text-muted-foreground">{u.email || 'Sem e-mail'}</p></td>
            <td className="pr-3 whitespace-nowrap">{fmt(u.trialStartedAt)}</td><td className="pr-3 whitespace-nowrap">{fmt(u.lastActivity)}</td>
            <td><p>{labels[u.reason] || 'Motivo desconhecido'}</p><span className="text-xs text-muted-foreground">{u.source === 'reported' ? 'Informado pelo cliente' : u.source === 'observed' ? 'Sinal do sistema' : 'Dados insuficientes'}</span></td>
          </tr>)}</tbody>
        </table></div>}
      <div className="mt-3 flex justify-between items-center"><Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(n => Math.max(0,n-50))}>Anterior</Button><span className="text-xs text-muted-foreground">Página {offset/50+1}</span><Button variant="outline" size="sm" disabled={!data.hasMore} onClick={() => setOffset(n => n+50)}>Próxima</Button></div>
    </>}
  </section>;
}
