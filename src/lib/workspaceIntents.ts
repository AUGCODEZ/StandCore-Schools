let pendingNewGrievanceIntent = false;
let pendingWeeklyDigestIntent = false;

export function triggerNewGrievance(): void {
  pendingNewGrievanceIntent = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('standcore:new-grievance'));
  }
}

export function consumeNewGrievanceIntent(): boolean {
  if (!pendingNewGrievanceIntent) return false;
  pendingNewGrievanceIntent = false;
  return true;
}

export function triggerWeeklyDigest(): void {
  pendingWeeklyDigestIntent = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('standcore:open-weekly-digest'));
  }
}

export function consumeWeeklyDigestIntent(): boolean {
  if (!pendingWeeklyDigestIntent) return false;
  pendingWeeklyDigestIntent = false;
  return true;
}
