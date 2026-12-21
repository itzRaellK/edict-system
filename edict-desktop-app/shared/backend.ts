/** Public desktop destination. Local Docker backend (edict-backend compose), published on loopback only. */
export const backendEndpoint = {host:'127.0.0.1',port:3100} as const;
export const backendAddress = `http://${backendEndpoint.host}:${backendEndpoint.port}`;
/** Word editor (same compose). It is shown in a frame, and index.html allows only this address. */
export const editorAddress='http://127.0.0.1:3101';
