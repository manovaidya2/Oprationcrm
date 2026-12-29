import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useLiveRefresh } from './realtime';

// The Research Work requests of one desk (TF Panel, Research Work Coordinator) in tabs; one of them open: ?request=id.
// list(): loads them. tabs: their keys. statusOf(request): the tab it is in. first: the tab the page opens on; '' = the
// first one with a request in it. list, tabs and statusOf must stay the same between renders.
export function usePhdRequests({ list, tabs, statusOf, first = '' }) {
  const [params, setParams] = useSearchParams();
  const openId = params.get('request');
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [tab, setTab] = useState(first);
  const cameBackFrom = useRef('');          // the request just closed
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    list()
      .then(fresh => {
        if (!alive) return;
        const all = fresh || [];
        const closed = all.find(s => s._id === cameBackFrom.current);
        cameBackFrom.current = '';
        setRows(all);
        // the tab stays, but not on an empty one after its last request moved on: then the tab that request is in now
        setTab(prev => {
          if (prev && (!closed || all.some(s => statusOf(s) === prev))) return prev;
          const now = closed && statusOf(closed);
          return tabs.includes(now) ? now : prev || tabs.find(t => all.some(s => statusOf(s) === t)) || tabs[0];
        });
      })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading Research Work'); setRows(prev => prev || []); setTab(prev => prev || tabs[0]); } });
    return () => { alive = false; };
  }, [tick, list, tabs, statusOf]);
  useLiveRefresh(['phd'], load);

  return {
    openId, rows, tab, setTab,
    open: id => setParams({ request: id }),
    close: () => { cameBackFrom.current = openId; setParams({}); load(); },
    // the open request was moved on: its new tab is the one the list shows after it
    moved: fresh => { const to = statusOf(fresh); if (tabs.includes(to)) setTab(to); },
  };
}
