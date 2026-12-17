import net from 'node:net';

/**
 * Default path for the local Casimir control pipe.
 * @type {string}
 */
export const DEFAULT_PIPE_PATH =
  process.env.CASIMIR_PIPE_PATH || '\\\\.\\pipe\\casimir_control_v1';

/**
 * Sends one JSON request to the Casimir control pipe.
 * @param {Parameters<typeof import('@casimir-gpu/mcp').callCasimirPipe>[0]} payload - Request object.
 * @param {number} [timeoutMs=15000] - Timeout in milliseconds.
 * @param {string} [pipePath] - Named-pipe path.
 * @returns {ReturnType<typeof import('@casimir-gpu/mcp').callCasimirPipe>} Parsed response.
 * @throws {Error} When connecting, parsing, or waiting fails.
 */
export function callCasimirPipe(
  payload,
  timeoutMs = 15000,
  pipePath = DEFAULT_PIPE_PATH,
) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(pipePath);
    let settled = false;
    let response = '';
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      callback(value);
    };
    const timer = setTimeout(() => {
      finish(reject, new Error(
        `Casimir pipe timeout after ${timeoutMs}ms (${payload.method})`,
      ));
    }, timeoutMs);
    const parseResponse = () => {
      const line = response.split('\n', 1)[0].trim();
      try {
        finish(resolve, JSON.parse(line));
      } catch {
        finish(reject, new Error(
          `Invalid JSON from Casimir pipe: ${line.slice(0, 200)}`,
        ));
      }
    };
    socket.on('connect', () => {
      socket.write(`${JSON.stringify(payload)}\n`, 'utf8');
    });
    socket.on('data', (chunk) => {
      response += chunk.toString('utf8');
      if (response.includes('\n')) parseResponse();
    });
    socket.on('error', (error) => {
      finish(reject, new Error(
        `Failed to connect to Casimir (${pipePath}): ${error.message}`,
      ));
    });
    socket.on('close', () => {
      if (response.trim()) parseResponse();
      else finish(reject, new Error('Casimir pipe closed without response'));
    });
  });
}
