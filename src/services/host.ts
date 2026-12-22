/** Puente con el programa de Windows. En el navegador no existe y `desktop` es falso. */
interface Reply {
  request?: string;
  event?: string;
  error?: string;
  cancelled?: boolean;
}
interface WebView {
  postMessage(message: unknown): void;
  addEventListener(event: 'message', listener: (e: MessageEvent<Reply>) => void): void;
}
const webview =
  typeof window === 'undefined'
    ? undefined
    : (window as typeof window & { chrome?: { webview?: WebView } }).chrome?.webview;
export const desktop = !!webview;

const waiting = new Map<string, { resolve(value: never): void; reject(error: Error): void }>();
const listeners = new Map<string, Set<(data: never) => void>>();
webview?.addEventListener('message', ({ data }) => {
  if (data.event) {
    for (const listener of listeners.get(data.event) ?? []) listener(data as never);
    return;
  }
  const call = waiting.get(data.request ?? '');
  if (!call) return;
  waiting.delete(data.request!);
  if (data.cancelled) call.reject(new DOMException('Cancelado', 'AbortError'));
  else if (data.error) call.reject(new Error(data.error));
  else call.resolve(data as never);
});

/** Pide algo a Windows. Los textos de error ya vienen listos para enseñarse. */
export function host<T = unknown>(action: string, data: object = {}): Promise<T> {
  if (!webview) return Promise.reject(new Error('Disponible en NODRA para Windows.'));
  return new Promise<T>((resolve, reject) => {
    const request = crypto.randomUUID();
    waiting.set(request, { resolve, reject });
    webview.postMessage({ ...data, action, request });
  });
}
export function onHost<T>(event: string, listener: (data: T) => void) {
  const set = listeners.get(event) ?? new Set();
  listeners.set(event, set.add(listener as never));
  return () => {
    set.delete(listener as never);
  };
}
export const isCancel = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError';

const reported = new Set<string>();
/** Apunta un fallo en el registro del programa de Windows. En el navegador no hay dónde. */
export function logError(error: unknown) {
  if (!webview || isCancel(error)) return;
  const text =
    error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error);
  // El mismo fallo repetido (uno por dibujo, por ejemplo) no dice nada más.
  if (reported.has(text) || reported.size >= 20) return;
  reported.add(text);
  void host('log', { text }).catch(() => {});
}
