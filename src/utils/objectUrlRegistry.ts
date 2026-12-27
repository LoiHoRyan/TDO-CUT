/**
 * Centralized registry & cleanup helpers for browser blob: object URLs
 * so deleting or clearing media never leaks memory on desktop or mobile.
 */
const managedObjectUrls = new Set<string>();

export function registerObjectUrl(url: string | undefined | null): string | undefined {
  if (!url || !url.startsWith('blob:')) return url ?? undefined;
  managedObjectUrls.add(url);
  return url;
}

export function revokeDetachedBlobUrls(
  candidateUrls: Array<string | undefined | null>,
  retainedUrls: Iterable<string | undefined | null>
): number {
  const keepSet = new Set<string>();
  for (const u of retainedUrls) {
    if (u && u.startsWith('blob:')) keepSet.add(u);
  }
  const processed = new Set<string>();
  let revokedCount = 0;
  for (const candidate of candidateUrls) {
    if (!candidate || !candidate.startsWith('blob:') || keepSet.has(candidate) || processed.has(candidate)) continue;
    processed.add(candidate);
    try {
      URL.revokeObjectURL(candidate);
      revokedCount++;
    } catch {
      // Ignore revoke errors
    } finally {
      managedObjectUrls.delete(candidate);
    }
  }
  return revokedCount;
}

export function isTrackedObjectUrl(url: string | undefined | null): boolean {
  return Boolean(url && url.startsWith('blob:') && managedObjectUrls.has(url));
}

export function getTrackedObjectUrlCount(): number {
  return managedObjectUrls.size;
}
