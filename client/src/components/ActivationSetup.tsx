import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, Printer, ArrowRight, LifeBuoy, RefreshCw } from 'lucide-react';
import { Button } from './ui/button';
import { track } from '../lib/analytics';
import ActivationFeedback from './ActivationFeedback';

export interface ActivationStatus {
  attempted: boolean;
  confirmed: boolean;
  testConfirmed: boolean;
}
interface Props {
  status: ActivationStatus;
  connected: boolean;
  loading: boolean;
  failed: boolean;
  ready: boolean;
  providers: { id: string; displayName: string; configured?: boolean }[];
  connect: (id: string) => void;
  refresh: () => void;
  printFirst: () => void;
  onDismiss: () => void;
}
export default function ActivationSetup({ status, connected, loading, failed, ready, providers, connect, refresh, printFirst, onDismiss }: Props) {
  const [connecting, setConnecting] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const lastStep = useRef('');
  const step = !connected ? 'connect' : status.confirmed || status.attempted ? 'done' : ready ? 'first_label' : 'test';
  useEffect(() => {
    if (lastStep.current !== step) {
      lastStep.current = step;
      track('activation_step_view', { step });
    }
  }, [step]);
  return (
    <section className="bg-surface border border-border rounded-2xl shadow-sm p-5 sm:p-8 mb-6" aria-label="Primeiros passos">
      <div className="flex justify-between items-start gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider font-semibold text-primary mb-2">LabelGo · Primeiros passos</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Vamos imprimir sua primeira etiqueta?</h1>
          <p className="mt-2 text-sm text-muted-foreground">Não precisa instalar nada para imprimir pelo navegador. A automação é opcional.</p>
        </div>
        <button className="shrink-0 text-xs text-muted-foreground hover:underline" onClick={() => { track('activation_dismissed', { step }); setFeedback(true); }}>Pular por agora</button>
      </div>
      {feedback && <div className="mt-4"><ActivationFeedback step={step} onClose={onDismiss} /></div>}
      <div className="grid sm:grid-cols-3 gap-3 my-6">
        {[{ label: 'Conectar loja', done: connected }, { label: 'Testar impressora (opcional)', done: status.testConfirmed || status.confirmed }, { label: 'Imprimir pedido real', done: status.confirmed }].map((item) =>
          <div key={item.label} className="flex items-center gap-2 border border-border rounded-xl p-3 text-sm font-medium">
            {item.done ? <CheckCircle2 className="w-5 h-5 text-success shrink-0" /> : <Circle className="w-5 h-5 text-muted-foreground shrink-0" />}
            {item.label}
          </div>
        )}
      </div>
      <div className="bg-muted rounded-xl p-4 sm:p-6">
        {!connected ? <>
          <h2 className="font-semibold text-lg">Conecte sua loja</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-4">Escolha onde você vende. Vamos buscar suas etiquetas automaticamente.</p>
          <div className="flex flex-wrap gap-2">
            {providers.filter(p => p.configured !== false && ['mercadolivre', 'shopee', 'tiktok'].includes(p.id) && (p.id !== 'tiktok' || p.configured)).map(p =>
              <Button key={p.id} disabled={connecting} onClick={() => { setConnecting(true); track('activation_connect_clicked', { provider: p.id }); connect(p.id); window.setTimeout(() => setConnecting(false), 3000); }}>Conectar {p.displayName}<ArrowRight className="w-4 h-4" /></Button>
            )}
            {providers.length === 0 && <p className="text-sm text-muted-foreground">Carregando opções de conexão. Se não aparecerem, atualize a página.</p>}
          </div>
        </> : loading ? <p className="text-sm">Buscando pedidos disponíveis...</p> : failed && !ready ? <>
          <h2 className="font-semibold">Não conseguimos consultar todos os pedidos</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-3">Confira a conexão da loja ou tente buscar novamente.</p>
          <Button onClick={refresh}><RefreshCw className="w-4 h-4" />Tentar novamente</Button>
        </> : ready ? <>
          <h2 className="font-semibold text-lg">Sua primeira etiqueta está pronta</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-4">Abra a etiqueta de um pedido real, escolha sua impressora e confirme a impressão.</p>
          {failed && <p className="text-xs text-muted-foreground mb-3">Não conseguimos consultar todas as lojas, mas há um pedido disponível.</p>}
          <Button onClick={printFirst}><Printer className="w-4 h-4" />Abrir primeira etiqueta</Button>
        </> : <>
          <h2 className="font-semibold text-lg">Ainda não há pedidos prontos para imprimir</h2>
          <p className="text-sm text-muted-foreground mt-1 mb-4">Você pode testar a impressora agora, sem precisar de uma venda. Volte quando tiver um pedido pronto.</p>
          <Button variant="outline" onClick={refresh}><RefreshCw className="w-4 h-4" />Buscar pedidos novamente</Button>
        </>}
        <div className="flex flex-wrap items-center gap-4 mt-4">
          <a href="/print/test" target="_blank" rel="noopener noreferrer" onClick={() => track('activation_test_open')} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"><Printer className="w-4 h-4" />Imprimir etiqueta de teste</a>
          <a href="mailto:suporte@labelgo.com.br?subject=Ajuda%20com%20a%20primeira%20impress%C3%A3o" onClick={() => track('activation_help_clicked', { step })} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"><LifeBuoy className="w-4 h-4" />Preciso de ajuda</a>
        </div>
      </div>
    </section>
  );
}
