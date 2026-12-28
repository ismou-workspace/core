import { request } from 'node:http';

/**
 * Fetches `url` from the server listening on its port at 127.0.0.1, naming its host: reaches
 * subdomains of `localhost` without DNS, as their records would. Redirects are not followed.
 */
export function fetchByHost(url: string, headers: Record<string, string> = {}): Promise<Response> {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        port: target.port,
        path: `${target.pathname}${target.search}`,
        headers: { ...headers, host: target.host },
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () => {
          const answered = new Headers();
          for (const [name, value] of Object.entries(incoming.headers)) {
            for (const each of [value ?? []].flat()) answered.append(name, each);
          }
          const status = incoming.statusCode ?? 500;
          const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
          resolve(new Response(body, { status, headers: answered }));
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}
