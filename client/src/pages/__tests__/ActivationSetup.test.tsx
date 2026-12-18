// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ActivationSetup from '../../components/ActivationSetup';
import PrintTest from '../PrintTest';
import { track } from '../../lib/analytics';

vi.mock('../../lib/analytics', () => ({ track: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

const props = () => ({
  status: { attempted: false, confirmed: false, testConfirmed: false },
  connected: false, loading: false, failed: false, ready: false,
  providers: [{ id: 'mercadolivre', displayName: 'Mercado Livre', configured: true }, { id: 'tiktok', displayName: 'TikTok Shop', configured: false }],
  connect: vi.fn(), refresh: vi.fn(), printFirst: vi.fn(), onDismiss: vi.fn(),
});

describe('first-use activation', () => {
  it('guides users to an enabled marketplace and keeps the test available before connection', () => {
    const p = props();
    render(<ActivationSetup {...p} />);
    expect(screen.queryByRole('button', { name: /TikTok/ })).toBeNull();
    expect(screen.getByRole('link', { name: /etiqueta de teste/ }).getAttribute('href')).toBe('/print/test');
    fireEvent.click(screen.getByRole('button', { name: /Conectar Mercado Livre/ }));
    expect(p.connect).toHaveBeenCalledWith('mercadolivre');
  });
  it('shows a retry rather than claiming there are no orders when syncing fails', () => {
    const p = props();
    render(<ActivationSetup {...p} connected failed />);
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(p.refresh).toHaveBeenCalled();
    expect(screen.queryByText(/Ainda não há pedidos/)).toBeNull();
  });
  it('opens the first printable order even if another connected account has failed', () => {
    const p = props();
    render(<ActivationSetup {...p} connected ready failed />);
    fireEvent.click(screen.getByRole('button', { name: /Abrir primeira etiqueta/ }));
    expect(p.printFirst).toHaveBeenCalled();
  });
  it('records a demo confirmation only after explicit user feedback', () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<MemoryRouter><PrintTest /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Imprimir etiqueta de teste/ }));
    expect(track).toHaveBeenCalledWith('activation_test_print_attempt');
    expect(track).not.toHaveBeenCalledWith('activation_test_confirmed');
    fireEvent.click(screen.getByRole('button', { name: /Sim, funcionou/ }));
    expect(track).toHaveBeenCalledWith('activation_test_confirmed');
    expect(track).not.toHaveBeenCalledWith('activation_real_print_confirmed');
  });
});
