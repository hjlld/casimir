/** Base class for objects that notify typed event listeners. */
export class EventDispatcher {

	/**
     * Registers a listener.
     * @param {string} type - Event type.
     * @param {Parameters<import('@casimir-gpu/three').EventDispatcher["addEventListener"]>[1]} listener - Callback invoked with the event.
     */
	addEventListener( type, listener ) {

		this._listeners ??= {};
		( this._listeners[ type ] ??= [] ).push( listener );

	}
	/**
     * Tests whether a listener is registered.
     * @param {string} type - Event type.
     * @param {Parameters<import('@casimir-gpu/three').EventDispatcher["hasEventListener"]>[1]} listener - Registered callback.
     * @returns {boolean} Whether the listener exists.
     */
	hasEventListener( type, listener ) {

		return this._listeners?.[ type ]?.includes( listener ) === true;

	}
	/**
     * Removes one listener registration.
     * @param {string} type - Event type.
     * @param {Parameters<import('@casimir-gpu/three').EventDispatcher["removeEventListener"]>[1]} listener - Callback to remove.
     */
	removeEventListener( type, listener ) {

		const list = this._listeners?.[ type ];
		if ( ! list ) return;
		const index = list.indexOf( listener );
		if ( index !== - 1 ) list.splice( index, 1 );

	}
	/**
     * Dispatches an event to a snapshot of current listeners.
     * @param {Parameters<import('@casimir-gpu/three').EventDispatcher["dispatchEvent"]>[0]} event - Event with a type field.
     */
	dispatchEvent( event ) {

		const list = this._listeners?.[ event.type ];
		if ( ! list?.length ) return;
		event.target = this;
		for ( const listener of list.slice() ) listener.call( this, event );

	}

}
