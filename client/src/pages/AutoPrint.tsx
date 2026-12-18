import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../hooks/useAuth';
import { Printer, Zap, Copy, Check, Loader2, AlertCircle, Link2, AlertTriangle, Download } from 'lucide-react';
import Header from '../components/Header';
import { Button, buttonVariants } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import toast from 'react-hot-toast';

interface AutoPrintStatus {
  enabled: boolean;
  agentToken: string | null;
  printerName: string | null;
  lastPolledAt: string | null;
  lastHeartbeatAt?: string | null;
  agentStatus?: string;
  printerDiscovery?: { status: 'ok' | 'error'; printers: string[]; selected: string | null; selectedAvailable: boolean } | null;
  queue: { pending: number; printed: number; failed: number };
}

interface ReviewJob {
  id: number;
  shipment_id: number;
  created_at: string;
  claimed_at: string | null;
  last_error: string | null;
  sent_to_printer_at: string | null;
}

export default function AutoPrint() {
  useAuth();
  const navigate = useNavigate();

  const [status, setStatus] = useState<AutoPrintStatus | null>(null);
  const [reviewJobs, setReviewJobs] = useState<ReviewJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [enabling, setEnabling] = useState(false);
  const [printerName, setPrinterName] = useState('');
  const [copied, setCopied] = useState(false);
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [pairing, setPairing] = useState(false);

  const [arrange, setArrange] = useState<{ connected: boolean; enabled: boolean; method: 'pickup' | 'dropoff' } | null>(null);

  const fetchArrange = useCallback(async () => {
    try {
      const res = await fetch('/api/auto-print/shopee-arrange', { credentials: 'include' });
      if (res.ok) setArrange(await res.json());
    } catch {
      // non-critical
    }
  }, []);

  const saveArrange = async (enabledNext: boolean, method: 'pickup' | 'dropoff') => {
    try {
      const res = await fetch('/api/auto-print/shopee-arrange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ enabled: enabledNext, method })
      });
      if (!res.ok) throw new Error('Falha ao salvar');
      setArrange(await res.json());
      toast.success(enabledNext ? 'Organizar envio automático ativado.' : 'Organizar envio automático desativado.');
    } catch {
      toast.error('Erro ao salvar a configuração da Shopee.');
    }
  };

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auto-print/status', { credentials: 'include' });
      if (res.status === 403) {
        const data = await res.json().catch(() => null);
        if (data?.error === 'subscription_required' || data?.error === 'plan_upgrade_required') {
          navigate('/pricing');
          return;
        }
      }
      if (!res.ok) throw new Error('Falha ao carregar status');
      const data = await res.json();
      setStatus(data);
      if (data.printerName) setPrinterName(data.printerName);
    } catch {
      toast.error('Erro ao carregar configurações.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  const fetchReviewJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/auto-print/queue/review', { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setReviewJobs(data.jobs || []);
      }
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    fetchReviewJobs();
    fetchArrange();
    // Refresh queue stats every 10s
    const interval = setInterval(() => { fetchStatus(); fetchReviewJobs(); }, 10000);
    return () => clearInterval(interval);
  }, [fetchStatus, fetchReviewJobs, fetchArrange]);

  const handleEnable = async () => {
    setEnabling(true);
    try {
      const res = await fetch('/api/auto-print/enable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ printerName: printerName || undefined })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.error === 'plan_upgrade_required') {
          navigate('/pricing');
          return;
        }
        throw new Error('Falha ao ativar');
      }
      const data = await res.json();
      setStatus(prev => ({ ...prev, ...data, queue: prev?.queue || { pending: 0, printed: 0, failed: 0 } }));
      toast.success('Impressão automática ativada!');
    } catch {
      toast.error('Erro ao ativar impressão automática.');
    } finally {
      setEnabling(false);
    }
  };

  const handleDisable = async () => {
    setEnabling(true);
    try {
      const res = await fetch('/api/auto-print/disable', {
        method: 'POST',
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Falha ao desativar');
      setStatus(prev => prev ? { ...prev, enabled: false } : prev);
      toast.success('Impressão automática desativada.');
    } catch {
      toast.error('Erro ao desativar.');
    } finally {
      setEnabling(false);
    }
  };

  const handleSavePrinter = async () => {
    if (!printerName.trim()) return;
    try {
      const res = await fetch('/api/auto-print/printer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ printerName })
      });
      if (!res.ok) throw new Error('Falha ao salvar');
      toast.success('Impressora salva.');
      fetchStatus();
    } catch {
      toast.error('Erro ao salvar impressora.');
    }
  };

  const handlePairingCode = async () => {
    setPairing(true);
    try {
      const res = await fetch('/api/auto-print/pairing-code', {
        method: 'POST',
        credentials: 'include'
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.error === 'plan_upgrade_required') {
          navigate('/pricing');
          return;
        }
        throw new Error(data.error || 'Falha ao gerar código');
      }
      setPairingCode({ code: data.code, expiresAt: data.expiresAt });
      toast.success('Código gerado — válido por 10 minutos.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar código de pareamento.');
    } finally {
      setPairing(false);
    }
  };

  const handleResolve = async (jobId: number, action: 'requeue' | 'confirm_printed') => {
    try {
      const res = await fetch(`/api/auto-print/queue/${jobId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action })
      });
      if (!res.ok) throw new Error('Falha ao resolver');
      toast.success(action === 'requeue' ? 'Etiqueta reenfileirada.' : 'Marcada como impressa.');
      fetchReviewJobs();
      fetchStatus();
    } catch {
      toast.error('Erro ao resolver etiqueta.');
    }
  };

  const copyToken = () => {
    if (!status?.agentToken) return;
    navigator.clipboard.writeText(status.agentToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyCode = () => {
    if (!pairingCode) return;
    navigator.clipboard.writeText(pairingCode.code);
    toast.success('Código copiado!');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  const enabled = status?.enabled ?? false;
  const freshAgent = !!status?.lastHeartbeatAt && status.agentStatus === 'online' && Date.now() - new Date(status.lastHeartbeatAt).getTime() < 90000;
  const discovery = freshAgent ? status?.printerDiscovery : null;

  return (
    <div className="min-h-screen bg-background">
      <Header showSubscription showDashboard />

      <main className="max-w-3xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Zap className="w-6 h-6 text-primary" />
            Impressão Automática
          </h1>
          <p className="text-muted-foreground mt-1">
            O LabelGo detecta etiquetas liberadas pelo Mercado Livre e imprime automaticamente na sua impressora térmica.
          </p>
          <p className="text-xs text-muted-foreground/70 mt-1">
            Opcional — você sempre pode imprimir pelo navegador no Dashboard, sem instalar nada.
          </p>
        </div>

        {/* Status card */}
        <div className="bg-surface rounded-xl border border-border shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">Status</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {enabled
                  ? 'Ativo — o servidor monitora novas etiquetas continuamente.'
                  : 'Inativo — ative para começar a impressão automática.'}
              </p>
            </div>
            <Badge variant={enabled ? 'success' : 'neutral'} className="px-3 py-1 text-sm">
              {enabled ? 'Ativo' : 'Inativo'}
            </Badge>
          </div>

          {enabled && status?.queue && (
            <div className="grid grid-cols-3 gap-3 mt-4">
              <div className="bg-muted rounded-lg p-3 text-center">
                <div className="text-2xl font-bold text-foreground">{status.queue.pending}</div>
                <div className="text-xs text-muted-foreground">Na fila</div>
              </div>
              <div className="bg-success/10 rounded-lg p-3 text-center">
                <div className="text-2xl font-bold text-success">{status.queue.printed}</div>
                <div className="text-xs text-muted-foreground">Enviadas à impressora</div>
              </div>
              <div className="bg-danger/10 rounded-lg p-3 text-center">
                <div className="text-2xl font-bold text-danger">{status.queue.failed}</div>
                <div className="text-xs text-muted-foreground">Falhas</div>
              </div>
            </div>
          )}

          {enabled && status?.lastPolledAt && (
            <p className="text-xs text-muted-foreground mt-3">
              Última verificação: {new Date(status.lastPolledAt).toLocaleString('pt-BR')}
            </p>
          )}

          <div className="mt-4">
            {enabled ? (
              <button
                onClick={handleDisable}
                disabled={enabling}
                className="bg-danger/10 hover:bg-danger/20 text-danger px-5 py-2.5 rounded-lg font-semibold text-sm transition-colors disabled:opacity-50"
              >
                {enabling ? 'Desativando...' : 'Desativar'}
              </button>
            ) : (
              <Button onClick={handleEnable} disabled={enabling}>
                {enabling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                {enabling ? 'Ativando...' : 'Ativar Impressão Automática'}
              </Button>
            )}
          </div>
        </div>

        {/* Shopee: organizar envio automático (opt-in) */}
        {enabled && arrange?.connected && (
          <div className="bg-surface rounded-xl border border-border shadow-sm p-6 mb-6">
            <h2 className="text-lg font-semibold text-foreground">Shopee: organizar envio automaticamente</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Quando um pedido tiver nota fiscal válida, o LabelGo organiza o envio na Shopee e a etiqueta sai sozinha.
              Só pedidos com nota válida são organizados, uma única vez cada.
            </p>
            <div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-amber-800" role="note">
              <p className="font-semibold">Leia antes de ativar</p>
              <ul className="mt-1 list-disc pl-5 space-y-1">
                <li>Isso é uma ação real na sua loja da Shopee: o LabelGo pede à Shopee para organizar o envio por você.</li>
                <li>Escolha o mesmo método que sua loja usa. Coleta: a Shopee busca o pacote. Eu levo à agência: você leva o pacote. Se o método não estiver disponível para o pedido, ele é pulado.</li>
                <li>Vale também para pedidos antigos que ainda estão aguardando envio e já têm nota fiscal válida.</li>
                <li>Vem desligado. Só começa depois que você clicar em Ativar, e você pode desativar quando quiser.</li>
              </ul>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <select
                value={arrange.method}
                onChange={(e) => saveArrange(arrange.enabled, e.target.value as 'pickup' | 'dropoff')}
                className="border border-border rounded-lg px-3 py-2 text-sm bg-surface"
              >
                <option value="pickup">Coleta (a Shopee busca)</option>
                <option value="dropoff">Eu levo à agência</option>
              </select>
              <Button onClick={() => saveArrange(!arrange.enabled, arrange.method)}>
                {arrange.enabled ? 'Desativar' : 'Ativar'}
              </Button>
              <Badge variant={arrange.enabled ? 'success' : 'neutral'} className="px-3 py-1 text-sm">
                {arrange.enabled ? 'Ativo' : 'Inativo'}
              </Badge>
            </div>
          </div>
        )}

        {/* Needs review — uncertain outcomes, never auto-reprinted */}
        {enabled && reviewJobs.length > 0 && (
          <div className="bg-warning/10 border border-warning/40 rounded-xl p-6 mb-6">
            <h2 className="text-lg font-semibold text-amber-800 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              Verificar impressão ({reviewJobs.length})
            </h2>
            <p className="text-sm text-amber-700 mb-4">
              O agente perdeu contato no meio destas impressões. Para evitar etiquetas
              duplicadas, confira a impressora e diga o que aconteceu com cada uma.
            </p>
            <div className="space-y-3">
              {reviewJobs.map((job) => (
                <div key={job.id} className="bg-surface rounded-lg border border-warning/40 p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono text-sm text-foreground">Envio #{job.shipment_id}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {job.sent_to_printer_at
                        ? `Enviada à impressora em ${new Date(job.sent_to_printer_at).toLocaleString('pt-BR')}`
                        : `Reclamada em ${job.claimed_at ? new Date(job.claimed_at).toLocaleString('pt-BR') : '-'}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleResolve(job.id, 'confirm_printed')}
                      className="bg-green-100 hover:bg-green-200 text-green-800 px-3 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Saiu impressa
                    </button>
                    <button
                      onClick={() => handleResolve(job.id, 'requeue')}
                      className="bg-muted hover:bg-border text-foreground px-3 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Não saiu — reenviar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {enabled && (
          <>
            {/* Pairing + installer */}
            <div className="bg-surface rounded-xl border border-border shadow-sm p-6 mb-6">
              <h2 className="text-lg font-semibold text-foreground mb-2 flex items-center gap-2">
                <Link2 className="w-5 h-5 text-muted-foreground" />
                Conectar o agente
              </h2>
              <p className="text-sm text-muted-foreground mb-4">
                Instale o LabelGo Agent no computador ligado à impressora. Não precisa
                instalar Node nem editar arquivos: o instalador pede apenas o código
                de pareamento abaixo.
              </p>

              <ol className="space-y-3 text-sm text-muted-foreground mb-5">
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-secondary text-secondary-foreground rounded-full flex items-center justify-center text-xs font-bold">1</span>
                  <span>Instale o app <strong>Label Go</strong> no Windows pela Microsoft Store ou pelo instalador direto.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-secondary text-secondary-foreground rounded-full flex items-center justify-center text-xs font-bold">2</span>
                  <span>Gere o código de pareamento abaixo e digite-o no aplicativo que abre após a instalação.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex-shrink-0 w-6 h-6 bg-secondary text-secondary-foreground rounded-full flex items-center justify-center text-xs font-bold">3</span>
                  <span>Escolha a impressora, imprima a etiqueta de teste e pronto — o agente inicia sozinho junto com o Windows.</span>
                </li>
              </ol>

              <div className="flex flex-col sm:flex-row gap-3">
                <a href="https://apps.microsoft.com/detail/9NJGXJJTR1FP" target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary' })}><Download className="w-4 h-4" /> Baixar na Microsoft Store</a>
                <a href="/downloads/LabelGoAgent-Setup.exe" className={buttonVariants({ variant: 'outline' })}><Download className="w-4 h-4" /> Instalador Windows (.exe)</a>
                {!pairingCode && (
                  <Button onClick={handlePairingCode} disabled={pairing}>
                    {pairing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                    Gerar código de pareamento
                  </Button>
                )}
              </div>

              {pairingCode && (
                <div className="bg-secondary/20 border border-secondary rounded-lg p-4 text-center mt-4">
                  <p className="text-xs text-foreground/70 mb-1">Código de pareamento (válido por 30 min)</p>
                  <div className="flex items-center justify-center gap-3">
                    <span className="text-3xl font-mono font-bold tracking-widest text-foreground">
                      {pairingCode.code}
                    </span>
                    <button
                      onClick={copyCode}
                      className="bg-surface hover:bg-secondary/50 text-foreground border border-secondary px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors"
                    >
                      Copiar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Printer name */}
            <div className="bg-surface rounded-xl border border-border shadow-sm p-6 mb-6">
              <h2 className="text-lg font-semibold text-foreground mb-2 flex items-center gap-2">
                <Printer className="w-5 h-5 text-muted-foreground" />
                Impressora
              </h2>
              <p className="text-sm text-muted-foreground mb-3">
                Nome da impressora usada pelo agente (escolhida durante o setup).
              </p>
              <div className="rounded-lg border border-border bg-muted p-4 mb-4 text-sm" aria-live="polite">
                {!freshAgent ? <p>Abra o LabelGo Agent no computador conectado à impressora para detectar as impressoras automaticamente.</p>
                : !discovery ? <p>Agente conectado. Atualize o aplicativo para visualizar as impressoras detectadas aqui.</p>
                : discovery.status === 'error' ? <p>Não foi possível consultar as impressoras. Verifique o serviço de impressão do computador.</p>
                : discovery.printers.length === 0 ? <p>Nenhuma impressora detectada. Instale a impressora nas configurações do computador.</p>
                : <>
                  <p className="font-semibold">{discovery.printers.length} impressora(s) detectada(s)</p>
                  <ul className="mt-2 space-y-1">{discovery.printers.map(name => <li key={name} className="break-all">{name}{name === discovery.selected ? ' · Selecionada no aplicativo' : ''}</li>)}</ul>
                  {!discovery.selectedAvailable && <p className="mt-2 text-amber-700">Escolha uma impressora disponível no aplicativo LabelGo Agent.</p>}
                  {discovery.selectedAvailable && <p className="mt-2 text-muted-foreground">Impressora localizada. Faça uma impressão de teste no aplicativo para verificar a saída física.</p>}
                </>}
              </div>
              <div className="flex gap-2">
                <Input
                  type="text"
                  value={printerName}
                  onChange={(e) => setPrinterName(e.target.value)}
                  placeholder="Ex: Zebra_ZD420"
                  className="flex-1"
                />
                <Button variant="outline" onClick={handleSavePrinter}>
                  Salvar
                </Button>
              </div>
            </div>

            {/* Agent token — advanced/dev installs only */}
            {status?.agentToken && (
              <div className="bg-surface rounded-xl border border-border shadow-sm p-6 mb-6">
                <h2 className="text-lg font-semibold text-foreground mb-2">
                  Token do Agente
                </h2>
                <p className="text-sm text-muted-foreground mb-3">
                  <strong>Não é o código de pareamento.</strong> Só use este token para instalação manual (sem o instalador). O pareamento por código já configura tudo automaticamente.
                </p>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    readOnly
                    value={status.agentToken}
                    className="flex-1 font-mono bg-muted"
                  />
                  <Button variant="outline" onClick={copyToken}>
                    {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </Button>
                </div>

                <div className="mt-4 p-3 bg-warning/10 border border-warning/40 rounded-lg flex gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800">
                    Mantenha o agente rodando na máquina onde a impressora está conectada.
                    O computador precisa estar ligado e com internet.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
