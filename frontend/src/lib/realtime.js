import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

// Live updates from the server (socket.io, same host as the API). The server sends:
//  - 'notification'        a notification was written for this login
//  - 'changed' { topic }   data shown on some page changed ('payment-queries' | 'payments' | 'documents');
//                          the page refetches it through the API
const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const ORIGIN = (() => { try { return new URL(API, window.location.origin).origin; } catch { return window.location.origin; } })();

let socket = null;
let socketToken = null;

export function connectRealtime() {
  let token = null;
  try { token = localStorage.getItem('crm_token'); } catch { /* storage blocked */ }
  if (!token) return null;
  if (socket && socketToken === token) return socket;
  if (socket) socket.disconnect();
  socketToken = token;
  socket = io(ORIGIN, { auth: { token }, reconnection: true });
  return socket;
}

export function disconnectRealtime() {
  if (socket) socket.disconnect();
  socket = null;
  socketToken = null;
}

export function onRealtime(event, handler) {
  const s = connectRealtime();
  if (!s) return () => {};
  s.on(event, handler);
  return () => s.off(event, handler);
}

const LIVE_GAP_MS = 4000;   // a page refreshes itself at most this often for other logins' changes

// A page refreshes itself (quietly) when data it shows changes anywhere — another login, another tab.
// accept(msg) (optional): skip changes the page does not show, e.g. msg.studentId of another student.
// gap (ms): the least time between two refreshes of this page (a page that reloads a big list passes a longer one)
export function useLiveRefresh(topics, refresh, accept, gap = LIVE_GAP_MS) {
  const ref = useRef(refresh);
  const acceptRef = useRef(accept);
  useEffect(() => { ref.current = refresh; acceptRef.current = accept; });
  const key = topics.join(',');
  useEffect(() => {
    const wanted = key.split(',');
    let timer = null;
    let last = 0;          // when this page last refreshed itself
    let waiting = false;   // something changed while the tab was in the background
    const refreshNow = () => {
      if (document.hidden) { waiting = true; return; }   // refreshed when the tab is looked at again
      waiting = false;
      last = Date.now();
      ref.current();
    };
    const off = onRealtime('changed', (msg = {}) => {
      if (!wanted.includes(msg.topic)) return;
      if (acceptRef.current && !acceptRef.current(msg)) return;
      clearTimeout(timer);
      // several changes at once: one refresh; a busy office (changes every second): one refresh every few seconds
      timer = setTimeout(refreshNow, Math.max(400, gap - (Date.now() - last)));
    });
    const onShow = () => { if (!document.hidden && waiting) { clearTimeout(timer); timer = setTimeout(refreshNow, 200); } };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); off(); };
  }, [key, gap]);
}
