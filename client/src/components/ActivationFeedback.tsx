import { useState } from 'react';
import { track } from '../lib/analytics';

const reasons = [
  ['no_orders', 'Ainda não tenho pedidos'],
  ['no_printer', 'Não tenho uma impressora disponível'],
  ['connection', 'Não consegui conectar minha loja'],
  ['printer_setup', 'Não consegui configurar a impressora'],
  ['print_error', 'Tive um erro na impressão'],
  ['mobile', 'Estou no celular, vou tentar no computador'],
  ['just_browsing', 'Só estava conhecendo o sistema'],
  ['other', 'Outro motivo'],
] as const;

export default function ActivationFeedback({ step, onClose }: { step: string; onClose?: () => void }) {
  const [sent, setSent] = useState(false);
  return sent ? <p role="status" className="text-sm text-success">Obrigado pelo feedback!</p> :
    <div className="rounded-lg border border-border bg-surface p-3">
      <p className="text-sm font-medium mb-2">O que impediu você de imprimir? <span className="font-normal text-muted-foreground">(opcional)</span></p>
      <div className="flex flex-wrap gap-2">
        {reasons.map(([reason, label]) => <button key={reason} type="button" className="text-xs rounded-lg border border-border px-3 py-2 hover:border-primary" onClick={() => {
          track('activation_feedback', { reason, step });
          setSent(true);
          onClose?.();
        }}>{label}</button>)}
        {onClose && <button className="text-xs text-muted-foreground px-2" onClick={onClose}>Pular sem responder</button>}
      </div>
    </div>;
}
