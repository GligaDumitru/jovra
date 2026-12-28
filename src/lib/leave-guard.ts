// Spec 0014, AC-8: a control outside the builder (create resume, sign out)
// that takes the person off the page goes through `confirmLeave`, so a page
// with an unanswered conflict can ask first. With no guard registered it
// runs at once.
type Ask = (proceed: () => void) => void;

let ask: Ask | null = null;

export function registerLeaveGuard(guard: Ask) {
  ask = guard;
  return () => {
    if (ask === guard) {
      ask = null;
    }
  };
}

export function confirmLeave(proceed: () => void) {
  if (ask) {
    ask(proceed);
  } else {
    proceed();
  }
}
