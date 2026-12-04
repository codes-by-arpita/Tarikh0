interface StatusBannersProps {
  offlineFallback?: boolean;
  offlineMessage?: string;
  successMessage?: string | null;
  errorMessage?: string | null;
}

export function StatusBanners({
  offlineFallback = false,
  offlineMessage = "Offline Mode — Showing Local Snapshot from IndexedDB / Contract Mock.",
  successMessage,
  errorMessage,
}: StatusBannersProps) {
  return (
    <>
      {offlineFallback && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          {offlineMessage}
        </div>
      )}
      {successMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-900"
        >
          {successMessage}
        </div>
      )}
      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-900"
        >
          {errorMessage}
        </div>
      )}
    </>
  );
}
