import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { track } from '../lib/analytics';
import ActivationFeedback from '../components/ActivationFeedback';

export default function PrintTest() {
  const [attempted, setAttempted] = useState(false);
  const [result, setResult] = useState<'yes' | 'no' | null>(null);
  return (
    <main className="min-h-screen bg-muted p-4 sm:p-8 test-page">
      <style>{`
        @page { size: 100mm 150mm; margin: 0; }
        @media print {
          html, body, #root, .test-page { margin:0 !important; padding:0 !important; background:white !important; min-height:0 !important; }
          .test-controls { display:none !important; }
          .test-label { box-sizing:border-box; width:100mm !important; height:150mm !important; max-width:none !important; margin:0 !important; padding:8mm !important; border:0 !important; box-shadow:none !important; break-inside:avoid; }
        }
      `}</style>
      <div className="test-controls max-w-xl mx-auto mb-5">
        <Link to="/dashboard" className="text-sm text-primary hover:underline">← Voltar aos pedidos</Link>
        <h1 className="text-2xl font-bold mt-3">Teste sua impressora</h1>
        <p className="text-sm text-muted-foreground mt-2">Escolha sua impressora, papel 100 × 150 mm (ou o formato disponível), escala 100% e desative cabeçalhos e rodapés. Não use esta etiqueta em uma encomenda.</p>
        <Button className="mt-4" onClick={() => { track('activation_test_print_attempt'); setAttempted(true); setResult(null); window.print(); }}>Imprimir etiqueta de teste</Button>
        {attempted && !result && <div className="mt-4 bg-surface border border-border rounded-xl p-4">
          <p className="font-semibold mb-3">A etiqueta saiu corretamente?</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => { track('activation_test_confirmed'); setResult('yes'); }}>Sim, funcionou!</Button>
            <Button variant="outline" onClick={() => { track('activation_test_failed'); setResult('no'); }}>Não consegui imprimir</Button>
          </div>
        </div>}
        {result === 'yes' && <p className="mt-4 text-sm font-medium text-success">Ótimo! Volte aos pedidos para imprimir sua primeira etiqueta real.</p>}
        {result === 'no' && <div className="mt-4 text-sm"><p>Verifique se a impressora está ligada, aparece nas opções de impressão e tem papel. Tente novamente.</p><a className="text-primary underline" href="mailto:suporte@labelgo.com.br?subject=Teste%20de%20impress%C3%A3o">Pedir ajuda ao suporte</a><div className="mt-3"><ActivationFeedback step="test" /></div></div>}
      </div>
      <article className="test-label bg-white text-black max-w-[100mm] min-h-[135mm] mx-auto border border-black p-6 flex flex-col justify-between">
        <div><p className="font-bold text-2xl">LabelGo</p><p className="text-xs uppercase mt-2 tracking-widest">Demonstração • sem valor postal</p></div>
        <div className="border-2 border-black p-4 text-center"><p className="text-3xl font-bold">TESTE</p><p className="text-lg mt-2">NÃO ENVIAR</p><p className="mt-3 text-sm">Etiqueta 100 × 150 mm</p></div>
        <div className="space-y-3"><div className="border border-black p-3"><p className="text-xs">DESTINATÁRIO FICTÍCIO</p><p className="font-bold">Cliente de demonstração</p><p className="text-sm">Pedido de teste — sem endereço real</p></div><div className="h-10 border-2 border-black flex items-center justify-center text-xs font-bold">ÁREA DE TESTE DE ALINHAMENTO</div></div>
        <p className="text-xs text-center">Não contém código de rastreamento. Apenas para verificar a impressão.</p>
      </article>
    </main>
  );
}
