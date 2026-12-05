import { useSyncExternalStore } from "react";

export interface GatewayStatusSnapshot {
  browserOnline: boolean;
  gatewayReachable: boolean;
  checkedOnce: boolean;
  lastSuccessfulSyncAt: string | null;
}

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === "true";

let state: GatewayStatusSnapshot = {
  browserOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  gatewayReachable: !USE_MOCKS && (typeof navigator !== "undefined" ? navigator.onLine : true),
  checkedOnce: USE_MOCKS,
  lastSuccessfulSyncAt: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function reportGatewayReachable(reachable: boolean) {
  const nextReachable = USE_MOCKS ? false : reachable;
  const nextSync = nextReachable ? new Date().toISOString() : state.lastSuccessfulSyncAt;
  if (
    state.gatewayReachable === nextReachable &&
    state.checkedOnce &&
    state.lastSuccessfulSyncAt === nextSync
  ) {
    return;
  }
  state = {
    ...state,
    gatewayReachable: nextReachable,
    checkedOnce: true,
    lastSuccessfulSyncAt: nextSync,
  };
  emit();
}

export function reportBrowserOnline(online: boolean) {
  const nextReachable = online ? state.gatewayReachable : false;
  if (state.browserOnline === online && state.gatewayReachable === nextReachable) {
    return;
  }
  state = {
    ...state,
    browserOnline: online,
    gatewayReachable: nextReachable,
    checkedOnce: online ? state.checkedOnce : true,
  };
  emit();
}

export function subscribeGatewayStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGatewayStatusSnapshot(): GatewayStatusSnapshot {
  return state;
}

export function useGatewayStatus(): GatewayStatusSnapshot {
  return useSyncExternalStore(subscribeGatewayStatus, getGatewayStatusSnapshot);
}
