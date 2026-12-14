import { useEffect, useState } from "react";

// For the pages an emailed link opens. The server passes the token in from
// the query string; this keeps it, so a failed submit can be retried, and
// takes it out of the visible URL and the history entry. A shared screenshot,
// or someone scrolling back through history on a shared machine, then does
// not hand over a live token.
export function useUrlToken(tokenFromUrl: string): string {
  const [token] = useState(tokenFromUrl);

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  return token;
}
