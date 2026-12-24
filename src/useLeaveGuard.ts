import { useEffect, useRef, useState } from 'react';
import { authToken } from './auth';

// The browser calls the listeners of window in the order in which they were added, capture or not.
// This one is added before the app is drawn, so it runs before the listener that shows the next page.
let hold: ((event: HashChangeEvent) => void) | null = null;
window.addEventListener('hashchange', event => hold?.(event));

/** Asks before unsaved edits are lost: on a reload, on a link and on the back button. */
export function useLeaveGuard(unsaved: boolean) {
  const [asking, setAsking] = useState(false);
  const leaving = useRef(false);
  useEffect(() => {
    if (!unsaved) return;
    const page = location.hash;
    function reload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    function navigate(event: HashChangeEvent) {
      // After the end of the session there is nothing to save with.
      if (leaving.current || !authToken()) {
        leaving.current = false;
        return;
      }
      event.stopImmediatePropagation();
      history.pushState(null, '', page);
      setAsking(true);
    }
    window.addEventListener('beforeunload', reload);
    hold = navigate;
    return () => {
      window.removeEventListener('beforeunload', reload);
      hold = null;
    };
  }, [unsaved]);
  return {
    asking,
    stay: () => setAsking(false),
    /** The page that the person wanted is one step back, on a link too. */
    leave() {
      setAsking(false);
      leaving.current = true;
      history.back();
    },
  };
}
