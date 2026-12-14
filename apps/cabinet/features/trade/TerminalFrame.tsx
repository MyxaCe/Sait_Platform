'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useLocale } from 'next-intl';
import type { OnboardingLabels, OnboardingPartConfig } from '@broker/api-client';
import { saveTourResultAction } from '@/lib/onboarding/actions';

/** Экскурсия по терминалу: тексты из CMS передаются терминалу сообщением. */
export interface TerminalTour {
  part: OnboardingPartConfig;
  labels: OnboardingLabels;
  autostart: boolean;
}

interface TerminalFrameProps {
  terminalUrl: string;
  site: string;
  title: string;
  accountKind?: 'demo' | 'real';
  symbol?: string | null;
  className?: string;
  tour?: TerminalTour | null;
}

const TOKEN_RETRY_DELAYS_MS = [1000, 3000];

export function TerminalFrame({ terminalUrl, site, title, accountKind = 'demo', symbol = null, className, tour = null }: TerminalFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const locale = useLocale();
  const src = `${terminalUrl}?site=${encodeURIComponent(site)}&lang=${locale}&locale=${locale}${symbol ? `&symbol=${encodeURIComponent(symbol)}` : ''}`;
  const terminalOrigin = new URL(terminalUrl).origin;
  const inFlightRef = useRef<Promise<void> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef(0);
  const deliveredOnReadyRef = useRef(false);
  const generationRef = useRef(0);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const sendToken = useCallback(
    async (reason: 'mount' | 'load' | 'ready' | 'refresh' | 'retry' = 'load') => {
      if (inFlightRef.current) return inFlightRef.current;
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      clearRetry();
      const gen = generationRef.current;
      let run: Promise<void> = Promise.resolve();
      run = (async () => {
        let shouldRetry = false;
        try {
          const res = await fetch(`/api/sso/token?account=${accountKind}`, {
            method: 'POST',
            credentials: 'same-origin',
          });
          if (generationRef.current !== gen) return;
          const currentTarget = frameRef.current?.contentWindow;
          if (!currentTarget) return;
          if (res.ok) {
            const { token } = (await res.json()) as { token: string };
            if (generationRef.current !== gen) return;
            retryAttemptRef.current = 0;
            if (reason === 'ready') deliveredOnReadyRef.current = true;
            currentTarget.postMessage({ type: 'sso.token', token }, terminalOrigin);
          } else if (res.status === 401 || res.status === 403) {
            retryAttemptRef.current = 0;
            currentTarget.postMessage({ type: 'sso.logout' }, terminalOrigin);
          } else {
            shouldRetry = true;
          }
        } catch {
          shouldRetry = true;
        } finally {
          if (inFlightRef.current === run) inFlightRef.current = null;
        }
        if (shouldRetry && generationRef.current === gen && retryAttemptRef.current < TOKEN_RETRY_DELAYS_MS.length) {
          const delay = TOKEN_RETRY_DELAYS_MS[retryAttemptRef.current++];
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            if (generationRef.current === gen) void sendToken('retry');
          }, delay);
        }
      })();
      inFlightRef.current = run;
      return run;
    },
    [terminalOrigin, accountKind, clearRetry],
  );

  const autostartSent = useRef(false);
  const sendTour = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (!target || !tour) return;
    const autostart = tour.autostart && !autostartSent.current;
    autostartSent.current = autostartSent.current || autostart;
    target.postMessage(
      {
        type: 'onboarding.tour.config',
        version: tour.part.version,
        steps: tour.part.steps,
        labels: tour.labels,
        autostart,
      },
      terminalOrigin,
    );
  }, [terminalOrigin, tour]);

  useEffect(() => {
    generationRef.current += 1;
    deliveredOnReadyRef.current = false;
    retryAttemptRef.current = 0;
    inFlightRef.current = null;
    clearRetry();
    void sendToken('mount');
    return () => {
      generationRef.current += 1;
      inFlightRef.current = null;
      clearRetry();
    };
  }, [sendToken, clearRetry]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== terminalOrigin) return;
      const data = event.data as { type?: string; status?: unknown; version?: unknown } | null;
      if (data?.type === 'sso.ready') {
        void sendToken('ready');
      } else if (data?.type === 'token.refresh.request') {
        void sendToken('refresh');
      } else if (data?.type === 'onboarding.tour.ready') {
        sendTour();
      } else if (data?.type === 'onboarding.tour.result' && tour) {
        const status = data.status === 'done' || data.status === 'skipped' ? data.status : null;
        if (status && data.version === tour.part.version) void saveTourResultAction('terminal', tour.part.version, status);
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [terminalOrigin, sendToken, sendTour, tour]);

  return (
    <iframe
      ref={frameRef}
      key={accountKind}
      src={src}
      title={title}
      onLoad={() => {
        if (!deliveredOnReadyRef.current) void sendToken('load');
      }}
      className={className ?? 'block h-svh w-full border-0 bg-elevated'}
      allow="clipboard-write; fullscreen"
      allowFullScreen
    />
  );
}
