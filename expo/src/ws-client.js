const heartbeatInterval = 20000
const initialReconnectDelay = 1000
const maxReconnectDelay = 15000

export class SnowChatWsClient {
    #socket = null
    #status = 'disconnected'
    #welcomed = false
    #listeners = new Map()
    #statusListeners = new Set()
    #heartbeat = null
    #reconnectTimer = null
    #reconnectDelay = initialReconnectDelay

    constructor({
        url,
        peerId,
        displayName,
        WebSocketImpl = globalThis.WebSocket,
        timers = globalThis
    }) {
        this.url = url
        this.peerId = peerId
        this.displayName = displayName
        this.WebSocketImpl = WebSocketImpl
        this.timers = timers
    }

    connect() {
        if (this.#status !== 'disconnected') return
        this.#setStatus('connecting')
        this.#openSocket()
    }

    disconnect() {
        this.#reconnectDelay = initialReconnectDelay
        this.#clearReconnectTimer()
        this.#releaseSocket()
        this.#setStatus('disconnected')
    }

    retryNow() {
        if (this.#status !== 'reconnecting' || this.#reconnectTimer === null) return
        this.#clearReconnectTimer()
        this.#reconnectDelay = initialReconnectDelay
        this.#openSocket()
    }

    reconnect() {
        if (this.#status === 'disconnected') return
        this.#clearReconnectTimer()
        this.#reconnectDelay = initialReconnectDelay
        this.#releaseSocket()
        this.#setStatus('reconnecting')
        this.#openSocket()
    }

    isWelcomed() {
        return this.#status === 'connected' && this.#welcomed
    }

    send(payload) {
        return this.#status === 'connected' && this.#write(payload)
    }

    setDisplayName(displayName) {
        const trimmed = typeof displayName === 'string' ? displayName.trim() : ''
        if (!trimmed) return false
        this.displayName = trimmed
        return this.send({ type: 'set_display_name', display_name: trimmed })
    }

    subscribe(type, handler) {
        if (typeof type === 'function') {
            handler = type
            type = '*'
        }
        const listeners = this.#listeners.get(type) ?? new Set()
        listeners.add(handler)
        this.#listeners.set(type, listeners)
        return () => {
            if (this.#listeners.get(type) !== listeners) return
            listeners.delete(handler)
            if (listeners.size === 0) this.#listeners.delete(type)
        }
    }

    subscribeStatus(handler) {
        this.#statusListeners.add(handler)
        return () => this.#statusListeners.delete(handler)
    }

    getStatus() {
        return this.#status
    }

    #setStatus(status) {
        if (this.#status === status) return
        this.#status = status
        for (const handler of [...this.#statusListeners]) handler(status)
    }

    #write(payload) {
        if (this.#socket?.readyState !== 1) return false

        try {
            this.#socket.send(JSON.stringify(payload))
            return true
        } catch {
            return false
        }
    }

    #openSocket() {
        if (this.#status === 'disconnected') return

        let socket
        try {
            socket = new this.WebSocketImpl(this.url)
        } catch {
            this.#scheduleReconnect()
            return
        }

        this.#socket = socket
        socket.onopen = () => {
            if (socket !== this.#socket || this.#status === 'connected') return

            if (!this.#write({ type: 'hello', peer_id: this.peerId, display_name: this.displayName })) {
                this.#releaseSocket()
                this.#scheduleReconnect()
                return
            }

            this.#reconnectDelay = initialReconnectDelay
            this.#heartbeat = this.timers.setInterval(() => this.send({ type: 'ping' }), heartbeatInterval)
            this.#setStatus('connected')
        }
        socket.onmessage = ({ data }) => {
            if (socket === this.#socket) this.#dispatch(data)
        }
        socket.onclose = () => {
            if (socket !== this.#socket) return
            this.#releaseSocket()
            this.#scheduleReconnect()
        }
    }

    #clearReconnectTimer() {
        if (this.#reconnectTimer === null) return
        this.timers.clearTimeout(this.#reconnectTimer)
        this.#reconnectTimer = null
    }

    #releaseSocket() {
        this.#welcomed = false
        if (this.#heartbeat !== null) {
            this.timers.clearInterval(this.#heartbeat)
            this.#heartbeat = null
        }

        const socket = this.#socket
        this.#socket = null
        if (!socket) return

        socket.onopen = null
        socket.onmessage = null
        socket.onclose = null
        if (socket.readyState < 2) socket.close()
    }

    #scheduleReconnect() {
        this.#reconnectTimer = this.timers.setTimeout(() => {
            this.#reconnectTimer = null
            this.#openSocket()
        }, this.#reconnectDelay)
        this.#reconnectDelay = Math.min(this.#reconnectDelay * 2, maxReconnectDelay)
        this.#setStatus('reconnecting')
    }

    #dispatch(data) {
        if (typeof data !== 'string') return

        let message
        try {
            message = JSON.parse(data)
        } catch {
            return
        }

        if (!message || typeof message.type !== 'string' || !message.type) return
        if (message.type === 'welcome') this.#welcomed = true

        const listeners = new Set([
            ...(this.#listeners.get(message.type) ?? []),
            ...(this.#listeners.get('*') ?? [])
        ])
        for (const handler of listeners) handler(message)
    }
}
