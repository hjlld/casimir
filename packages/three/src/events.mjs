export class EventDispatcher {
  addEventListener(type, listener) {
    this._listeners ??= {};
    (this._listeners[type] ??= []).push(listener);
  }
  hasEventListener(type, listener) {
    return this._listeners?.[type]?.includes(listener) === true;
  }
  removeEventListener(type, listener) {
    const list = this._listeners?.[type];
    if (!list) return;
    const index = list.indexOf(listener);
    if (index !== -1) list.splice(index, 1);
  }
  dispatchEvent(event) {
    const list = this._listeners?.[event.type];
    if (!list?.length) return;
    event.target = this;
    for (const listener of list.slice()) listener.call(this, event);
  }
}
