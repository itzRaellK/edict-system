/** Public desktop destination. Local Docker backend (edict-backend compose), published on loopback only. */
export const backendEndpoint = {host:'127.0.0.1',port:3100} as const;
export const backendAddress = `http://${backendEndpoint.host}:${backendEndpoint.port}`;
