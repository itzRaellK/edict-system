/** Public desktop destination. SSH forwarding is managed by local tooling only. */
export const backendEndpoint = {host:'127.0.0.1',port:13100} as const;
export const backendAddress = `http://${backendEndpoint.host}:${backendEndpoint.port}`;
