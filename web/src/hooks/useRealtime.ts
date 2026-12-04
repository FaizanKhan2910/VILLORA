import { useEffect, useRef } from 'react';

function readToken(): string | null {
  try {
    return (
      window.localStorage.getItem('villora_token') ??
      window.localStorage.getItem('auth_token') ??
      window.localStorage.getItem('token')
    );
  } catch {
    return null;
  }
}

export interface RealtimeMessage {
  event: string;
  channel?: string;
  data?: Record<string, unknown>;
}

interface UseRealtimeOptions {
  enabled?: boolean;
  poolIds?: Array<string | number>;
  onPoolUpdate?: (data: Record<string, unknown>, event: string) => void;
  onWalletUpdate?: (data: Record<string, unknown>, event: string) => void;
}

function buildWsUrl(token: string): string {
  const envBase = (
    (import.meta.env.VITE_API_BASE as string | undefined) ||
    (import.meta.env.VITE_API_URL as string | undefined)
  )?.trim();
  const apiBase = envBase || (import.meta.env.PROD ? 'https://villora.onrender.com' : '');
  if (apiBase && apiBase.startsWith('http')) {
    const wsBase = apiBase.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

export function useRealtime({ enabled = true, poolIds = [], onPoolUpdate, onWalletUpdate }: UseRealtimeOptions) {
  const onPoolRef = useRef(onPoolUpdate);
  const onWalletRef = useRef(onWalletUpdate);
  onPoolRef.current = onPoolUpdate;
  onWalletRef.current = onWalletUpdate;

  const poolKey = poolIds.map(String).sort().join(',');

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    const token = readToken();
    if (!token) return;

    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildWsUrl(token));
      } catch {
        return;
      }

      ws.onopen = () => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        for (const pid of poolIds) {
          ws.send(JSON.stringify({ action: 'subscribe_pool', pool_id: String(pid) }));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data) as RealtimeMessage;
          if (!msg.data) return;
          if (msg.event === 'pool_updated' && onPoolRef.current) {
            onPoolRef.current(msg.data, msg.event);
          } else if (msg.event === 'wallet_updated' && onWalletRef.current) {
            onWalletRef.current(msg.data, msg.event);
          }
        } catch {
          // ignore malformed ws frames
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws && ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, poolKey]);
}
