// Casimir Named Pipe RPC Client (\\.\pipe\casimir_control_v1)
import net from 'node:net';

export const DEFAULT_PIPE_PATH = process.env.CASIMIR_PIPE_PATH || '\\\\.\\pipe\\casimir_control_v1';

export function callCasimirPipe(payloadObj, timeoutMs = 15000, pipePath = DEFAULT_PIPE_PATH) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(pipePath);
    let settled = false;
    let accum = '';

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        sock.destroy();
        reject(new Error(`Casimir pipe timeout after ${timeoutMs}ms (${payloadObj.method})`));
      }
    }, timeoutMs);

    sock.on('connect', () => {
      const line = JSON.stringify(payloadObj) + '\n';
      sock.write(line, 'utf8');
    });

    sock.on('data', (chunk) => {
      accum += chunk.toString('utf8');
      const nl = accum.indexOf('\n');
      if (nl !== -1 && !settled) {
        settled = true;
        clearTimeout(timer);
        const line = accum.slice(0, nl).trim();
        sock.end();
        try {
          resolve(JSON.parse(line));
        } catch (err) {
          reject(new Error(`Invalid JSON from Casimir pipe: ${line.slice(0, 200)}`));
        }
      }
    });

    sock.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Failed to connect to Casimir (${pipePath}). Ensure Casimir.exe is running. (${err.message})`));
      }
    });

    sock.on('close', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (accum.trim()) {
          try {
            resolve(JSON.parse(accum.trim()));
          } catch (_) {
            reject(new Error(`Casimir pipe closed with partial data: ${accum.slice(0, 120)}`));
          }
        } else {
          reject(new Error('Casimir pipe closed without response'));
        }
      }
    });
  });
}
