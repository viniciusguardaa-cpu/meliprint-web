import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { track } from '../lib/analytics';
import ActivationFeedback from '../components/ActivationFeedback';
import { loadLabelPdfWithNotes } from '../lib/labelPdf';

function friendlyErrorMessage(detail: string): string {
  if (/not yet ready|ainda não está pronta/i.test(detail)) {
    return 'A etiqueta ainda não está pronta na Shopee. Aguarde alguns minutos e tente novamente.';
  }
  return 'Não foi possível carregar a etiqueta. Tente novamente.';
}

type InvoiceItem = {
  shipmentId: string;
  invoice: any;
};

export default function PrintLabels() {
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string>('');
  const [printReady, setPrintReady] = useState(false);
  const [printAsked, setPrintAsked] = useState(false);
  const [printResult, setPrintResult] = useState<'yes' | 'no' | null>(null);
  const [retry, setRetry] = useState(0);
  const [includePacking, setIncludePacking] = useState(searchParams.get('include_packing') === '1');
  const [includeInvoice, setIncludeInvoice] = useState(searchParams.get('include_invoice') === '1');
  const [notes, setNotes] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const loggedRef = useRef(false);

  // Which connected account these labels belong to (optional — defaults to
  // the user's mercadolivre account server-side for backwards compat).
  const accountId = searchParams.get('account_id') || '';
  const provider = searchParams.get('provider') || '';

  const rawIds = searchParams.get('shipment_ids') || searchParams.get('shipmentIds') || '';
  const shipmentIds = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const run = async () => {
      if (shipmentIds.length === 0) {
        setError('Nenhuma etiqueta selecionada.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setPrintReady(false);
      setPrintAsked(false);
      setPrintResult(null);
      setPdfUrl('');
      setNotes([]);
      loggedRef.current = false;

      try {
        const params = new URLSearchParams({ shipment_ids: shipmentIds.join(',') });
        if (accountId) params.set('account_id', accountId);
        if (provider) params.set('provider', provider);
        if (includePacking) params.set('include_packing', '1');
        if (includeInvoice) params.set('include_invoice', '1');
        const url = `/api/labels/pdf?${params.toString()}`;
        const { blob: pdf, notes: pdfNotes } = await loadLabelPdfWithNotes(url, controller.signal);
        if (controller.signal.aborted) return;
        setNotes(pdfNotes);
        objectUrl = URL.createObjectURL(pdf);
        setPdfUrl(objectUrl);
        track('activation_real_label_loaded');
        setLoading(false);

        try {
          const invRes = await fetch('/api/labels/invoices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ shipmentIds, accountId: accountId || undefined })
          });

          if (invRes.ok) {
            const data = await invRes.json();
            setInvoices(Array.isArray(data?.invoices) ? data.invoices : []);
          }
        } catch {
          setInvoices([]);
        }

      } catch (error) {
        if (controller.signal.aborted) return;
        track('activation_real_label_error');
        setError(error instanceof Error ? error.message : 'Erro ao carregar etiquetas.');
        setLoading(false);
      }
    };

    run();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [rawIds, accountId, provider, includePacking, includeInvoice, retry]);

  const printLabels = () => {
    if (!printReady || !iframeRef.current?.contentWindow) return;
    try {
      iframeRef.current.contentWindow.focus();
      track('activation_real_print_attempt');
      iframeRef.current.contentWindow.print();
      setPrintAsked(true);
      setPrintResult(null);
      // This records opening the print dialog, not physical printer success.
      if (!loggedRef.current) {
        loggedRef.current = true;
        fetch('/api/labels/print-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ shipmentIds, accountId: accountId || undefined, provider: provider || undefined })
        }).catch(() => { });
      }
    } catch {
      track('activation_real_print_error');
      setError('Não foi possível abrir a impressão. Abra o PDF e imprima pelo visualizador.');
    }
  };

  const openInvoices = () => {
    const urls = invoices
      .map((i) => i?.invoice?.fiscal_document?.pdf_url)
      .filter((u) => typeof u === 'string' && u.length > 0) as string[];

    for (const url of urls) {
      window.open(url, '_blank');
    }
  };

  return (
    <div className="min-h-screen bg-white">
      <style>{`
        * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        @page {
          size: 100mm 150mm !important;
          margin: 0mm !important;
          padding: 0mm !important;
        }
        @media print {
          .no-print {
            display: none !important;
          }
          iframe {
            height: 100vh !important;
          }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 bg-surface border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {loading ? 'Carregando...' : error ? 'Erro ao carregar a etiqueta' : `Etiquetas (${shipmentIds.length})`}
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={printLabels}
            disabled={!printReady}
          >
            Imprimir
          </Button>
          <Button
            variant="outline"
            onClick={openInvoices}
            disabled={invoices.length === 0}
          >
            Abrir NFs
          </Button>
        </div>
      </div>

      {(provider === '' || provider === 'mercadolivre') && (
        <div className="no-print px-4 py-2 text-sm flex flex-wrap items-center gap-4 border-b border-border">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includePacking} onChange={(e) => setIncludePacking(e.target.checked)} />
            Incluir conferência dos itens
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={includeInvoice} onChange={(e) => setIncludeInvoice(e.target.checked)} />
            Incluir NF
          </label>
        </div>
      )}
      <div className="no-print px-4 py-2 border-b border-border text-sm flex flex-wrap items-center gap-3">
        <Link to="/dashboard" className="text-primary hover:underline">← Voltar aos pedidos</Link>
        <span className="text-muted-foreground">Selecione a impressora e o papel 100 × 150 mm na janela de impressão.</span>
      </div>
      {printAsked && !printResult && <div className="no-print p-4 bg-muted flex items-center flex-wrap gap-3">
        <span className="text-sm font-medium">A etiqueta saiu corretamente?</span>
        <Button size="sm" onClick={() => { track('activation_real_print_confirmed'); setPrintResult('yes'); }}>Sim, imprimiu</Button>
        <Button size="sm" variant="outline" onClick={() => { track('activation_real_print_failed'); setPrintResult('no'); }}>Não consegui</Button>
      </div>}
      {printResult === 'yes' && <div className="no-print p-3 text-sm text-success">Impressão confirmada. <Link className="underline" to="/dashboard">Voltar aos pedidos</Link></div>}
      {printResult === 'no' && <div className="no-print p-3 text-sm">Confira a impressora, papel e conexão. Tente imprimir novamente ou <a className="underline text-primary" href="mailto:suporte@labelgo.com.br">peça ajuda</a>.<div className="mt-3"><ActivationFeedback step="real_print" /></div></div>}
      {notes.length > 0 && (
        <div className="no-print px-4 py-2 text-sm text-muted-foreground">{notes.join(' ')}</div>
      )}
      {pdfUrl && (
        <div className="no-print px-4 py-2 text-sm">
          {printReady ? 'PDF carregado. Confira a etiqueta e clique em Imprimir.' : 'Abrindo PDF...'}
          {' '}<a href={pdfUrl} target="_blank" rel="noreferrer">Abrir PDF</a>
        </div>
      )}
      {error ? (
        <div className="p-6 text-foreground">
          <p>{friendlyErrorMessage(error)}</p>
          <Button className="no-print mt-3" onClick={() => setRetry(n => n + 1)}>Tentar novamente</Button>
          <p className="mt-3 text-xs text-muted-foreground break-words">Detalhe técnico: {error.replace(/\s*A etiqueta ainda não está pronta na Shopee\. Aguarde alguns minutos e tente novamente\.?/gi, '').trim()}</p>
        </div>
      ) : pdfUrl ? (
        <iframe
          ref={iframeRef}
          onLoad={() => setPrintReady(true)}
          onError={() => { setPrintReady(false); setError('Não foi possível abrir o PDF.'); }}
          src={pdfUrl}
          style={{
            width: '100%',
            height: 'calc(100vh - 60px)',
            border: 'none'
          }}
          title="Etiquetas"
        />
      ) : null}

      {invoices.length > 0 && (
        <div className="no-print p-4 border-t border-border">
          <div className="text-sm font-semibold text-foreground mb-2">NFs</div>
          <div className="space-y-2">
            {invoices
              .map((i) => ({
                shipmentId: i.shipmentId,
                url: i?.invoice?.fiscal_document?.pdf_url as string | undefined
              }))
              .filter((x) => typeof x.url === 'string' && x.url.length > 0)
              .map((x) => (
                <a
                  key={x.shipmentId}
                  href={x.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-primary underline text-sm"
                >
                  NF do envio {x.shipmentId}
                </a>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
