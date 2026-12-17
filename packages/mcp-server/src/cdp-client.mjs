/** Chrome DevTools Protocol client for browser automation and page evaluation. */
export class CdpClient {
    /**
     * Creates a client.
     * @param {ConstructorParameters<typeof import('@casimir-gpu/mcp').CdpClient>[0]} [options] - Host, port, page URL match, and request timeout.
     */
  constructor(options = {}) {
    this.port = Number(options.port ?? process.env.CASIMIR_CDP_PORT ?? 9222);
    this.host = String(options.host ?? '127.0.0.1');
    this.targetMatch = options.targetMatch ? String(options.targetMatch) : '';
    this._socket = null;
    this._nextId = 1;
    this._pending = new Map();
    this._timeoutMs = Math.max(500, Number(options.timeoutMs ?? 15000));
  }

    /**
     * Opens the page WebSocket connection when needed.
     * @returns {Promise<CdpClient>} Connected client.
     * @throws {Error} When no page target or connection is available.
     */
  async connect() {
    if (this._socket?.readyState === WebSocket.OPEN) return this;
    const targets = await (await fetch(`http://${this.host}:${this.port}/json/list`)).json();
    const target = targets.find((entry) => entry.type === 'page' &&
      (!this.targetMatch || String(entry.url).includes(this.targetMatch))) ?? targets.find((entry) => entry.type === 'page');
    if (!target?.webSocketDebuggerUrl) throw new Error(`No CDP page target on ${this.host}:${this.port}`);
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    this._socket = socket;
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('CDP WebSocket connection failed')), { once: true });
    });
    socket.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.id == null) return;
      const pending = this._pending.get(message.id);
      if (!pending) return;
      this._pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message ?? 'CDP request failed'));
      else pending.resolve(message.result ?? {});
    });
    socket.addEventListener('close', () => {
      for (const pending of this._pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP connection closed'));
      }
      this._pending.clear();
      this._socket = null;
    });
    return this;
  }

    /**
     * Sends a protocol command.
     * @param {string} method - CDP method name.
     * @param {Parameters<import('@casimir-gpu/mcp').CdpClient["send"]>[1]} [params] - Method parameters.
     * @returns {ReturnType<import('@casimir-gpu/mcp').CdpClient["send"]>} Command result.
     * @throws {Error} When disconnected, timed out, or rejected by the page.
     */
  send(method, params = {}) {
    if (!this._socket || this._socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP client is not connected'));
    }
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, this._timeoutMs);
      this._pending.set(id, { resolve, reject, timer });
      this._socket.send(JSON.stringify({ id, method, params }));
    });
  }

    /**
     * Evaluates an async-capable function in the page.
     * @param {string} expression - Function source.
     * @param {Parameters<import('@casimir-gpu/mcp').CdpClient["evaluate"]>[1]} [args] - Serializable call arguments.
     * @returns {Promise<*>} Evaluated value.
     * @throws {Error} When page evaluation fails.
     */
  async evaluate(expression, args = []) {
    await this.connect();
    const serialized = JSON.stringify(args);
    const result = await this.send('Runtime.evaluate', {
      expression: `(async (...args) => (${expression})(...args))(...${serialized})`,
      awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (result.exceptionDetails) {
      const details = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`Page evaluation failed: ${details}`);
    }
    return result.result?.value;
  }

    /**
     * Navigates to a URL and waits for document completion.
     * @param {string} url - Destination URL.
     * @returns {Promise<boolean>} True after the document completes.
     * @throws {Error} When loading times out.
     */
  async navigate(url) {
    await this.connect();
    await this.send('Page.enable');
    await this.send('Page.navigate', { url: String(url) });
    const deadline = Date.now() + this._timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate('() => document.readyState === "complete"')) return true;
      } catch { /* navigation destroys the previous execution context */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out opening ${url}`);
  }

  /** Closes the page connection. */
  close() {
    this._socket?.close();
    this._socket = null;
  }
}

let defaultClient = null;
/**
 * Returns the shared client, replacing it when options are supplied.
 * @param {Parameters<typeof import('@casimir-gpu/mcp').getCdpClient>[0]} [options] - Client connection options.
 * @returns {CdpClient} Active client.
 */
export function getCdpClient(options = {}) {
  if (!defaultClient || Object.keys(options).length) defaultClient = new CdpClient(options);
  return defaultClient;
}
/**
 * Replaces the shared client.
 * @param {CdpClient|null} client - Client instance or null to clear it.
 */
export function setCdpClient(client) { defaultClient = client; }
