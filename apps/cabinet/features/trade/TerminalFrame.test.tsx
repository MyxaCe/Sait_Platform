import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TerminalFrame } from './TerminalFrame';

vi.mock('next-intl', () => ({ useLocale: () => 'ru' }));
vi.mock('@/lib/onboarding/actions', () => ({
  saveTourResultAction: vi.fn().mockResolvedValue(undefined),
}));

const ORIGIN = 'https://terminal.example.test';

function setupIframePostMessage() {
  const postMessage = vi.fn();
  const frame = screen.getByTitle('Терминал') as HTMLIFrameElement;
  Object.defineProperty(frame, 'contentWindow', {
    configurable: true,
    value: { postMessage },
  });
  return { frame, postMessage };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('TerminalFrame · SSO handshake', () => {
  it('шлёт токен сразу после монтирования, даже если onLoad у iframe пропустился при SSR-гидратации', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ token: 'jwt-mount' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TerminalFrame terminalUrl={`${ORIGIN}/`} site="apex-ru" title="Терминал" accountKind="real" />);
    const { postMessage } = setupIframePostMessage();

    // На mount fetch стартует синхронно; ждём микротаски.
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/sso/token?account=real', {
        method: 'POST',
        credentials: 'same-origin',
      });
    });
    await vi.waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith({ type: 'sso.token', token: 'jwt-mount' }, ORIGIN);
    });
  });

  it('отвечает на sso.ready из разрешённого origin и не дублирует запрос на последующем onLoad', async () => {
    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ token: `jwt-${++call}` }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(<TerminalFrame terminalUrl={`${ORIGIN}/`} site="apex-ru" title="Терминал" accountKind="demo" />);
    const { frame, postMessage } = setupIframePostMessage();

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));

    // Чужой origin игнорируется.
    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: { type: 'sso.ready' } }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Свой origin получает свежий токен.
    window.dispatchEvent(new MessageEvent('message', { origin: ORIGIN, data: { type: 'sso.ready' } }));
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: 'sso.token', token: 'jwt-2' }, ORIGIN));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // После успешной доставки по sso.ready событие onLoad не тратит лишний запрос.
    fireEvent.load(frame);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('при 503 не шлёт sso.logout, а повторяет запрос и доставляет токен после восстановления', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ token: 'jwt-recovered' }) });
    vi.stubGlobal('fetch', fetchMock);

    render(<TerminalFrame terminalUrl={`${ORIGIN}/`} site="apex-ru" title="Терминал" accountKind="real" />);
    const { postMessage } = setupIframePostMessage();

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalledWith({ type: 'sso.logout' }, ORIGIN);

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(postMessage).toHaveBeenCalledWith({ type: 'sso.token', token: 'jwt-recovered' }, ORIGIN);
  });

  it('при 401 шлёт sso.logout и не делает повторных попыток', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    render(<TerminalFrame terminalUrl={`${ORIGIN}/`} site="apex-ru" title="Терминал" accountKind="real" />);
    const { postMessage } = setupIframePostMessage();

    await vi.advanceTimersByTimeAsync(0);
    expect(postMessage).toHaveBeenCalledWith({ type: 'sso.logout' }, ORIGIN);

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
