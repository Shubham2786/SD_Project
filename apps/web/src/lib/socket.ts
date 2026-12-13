'use client';

import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';

export type WsStatus = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';

export function useRealtimeSocket(
  accessToken: string | null,
  rooms: string[],
  onEvent: (eventType: string, payload: unknown) => void,
) {
  const [status, setStatus] = useState<WsStatus>('DISCONNECTED');

  useEffect(() => {
    if (!accessToken) {
      setStatus('DISCONNECTED');
      return;
    }

    setStatus('CONNECTING');
    const socket: Socket = io(WS_URL, {
      transports: ['websocket'],
      auth: { token: accessToken },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    socket.on('connect', () => {
      setStatus('CONNECTED');
      for (const room of rooms) {
        socket.emit('room:subscribe', { room });
      }
      onEvent('socket.reconnected', {});
    });

    socket.on('disconnect', () => setStatus('DISCONNECTED'));
    socket.on('connect_error', () => setStatus('DISCONNECTED'));
    socket.onAny((eventName, data) => {
      onEvent(eventName, data);
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, rooms.join(',')]);

  return { status };
}

