import test from 'node:test'
import assert from 'node:assert/strict'
import { SnowChatWsClient } from '../ws-client.js'

function createHarness(mock) {
    const sockets = []
    class MockWebSocket {
        readyState = 0
        sent = []

        constructor(url) {
            this.url = url
            sockets.push(this)
        }

        open() {
            this.readyState = 1
            this.onopen?.()
        }

        close() {
            this.readyState = 3
            this.onclose?.()
        }

        receive(data) {
            this.onmessage?.({ data })
        }

        send(data) {
            this.sent.push(JSON.parse(data))
        }
    }

    const client = new SnowChatWsClient({
        url: 'ws://localhost:13063/ws',
        peerId: 'device-id',
        displayName: 'Alex',
        WebSocketImpl: MockWebSocket,
        timers: globalThis
    })
    mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
    return { client, sockets }
}

test('connects once, sends hello first, and rejects sends while closed', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    const message = { type: 'chat_send', text: 'Hello' }

    assert.equal(client.getStatus(), 'disconnected')
    assert.equal(client.send(message), false)
    client.connect()
    client.connect()
    assert.equal(client.getStatus(), 'connecting')
    assert.equal(sockets.length, 1)
    assert.equal(sockets[0].url, 'ws://localhost:13063/ws')
    assert.equal(client.send(message), false)

    const unsubscribe = client.subscribeStatus(status => {
        if (status === 'connected') assert.equal(client.send(message), true)
    })
    sockets[0].open()
    assert.equal(client.getStatus(), 'connected')
    assert.deepEqual(sockets[0].sent, [
        { type: 'hello', peer_id: 'device-id', display_name: 'Alex' },
        message
    ])
    unsubscribe()
    client.disconnect()
    assert.equal(client.send(message), false)
})

test('dispatches typed and wildcard messages, ignores malformed frames, and unsubscribes', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    const events = []
    const stopWelcome = client.subscribe('welcome', message => events.push(['welcome', message]))
    const stopAll = client.subscribe(message => events.push(['all', message]))
    const stopWildcard = client.subscribe('*', message => events.push(['wildcard', message]))

    client.connect()
    const [socket] = sockets
    socket.open()
    for (const invalid of ['{', 'null', '[]', '{"type":1}', '{}', new Uint8Array()]) {
        socket.receive(invalid)
    }

    const welcome = { type: 'welcome', history: [] }
    const pong = { type: 'pong' }
    socket.receive(JSON.stringify(welcome))
    stopWelcome()
    stopWildcard()
    socket.receive(JSON.stringify(pong))
    stopAll()
    socket.receive(JSON.stringify(pong))

    assert.deepEqual(events, [['welcome', welcome], ['all', welcome], ['wildcard', welcome], ['all', pong]])
    client.disconnect()
})

test('sends heartbeats while open and cancels them on either form of close', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()
    const [first] = sockets
    first.open()
    mock.timers.tick(19999)
    assert.equal(first.sent.length, 1)
    mock.timers.tick(1)
    assert.deepEqual(first.sent.at(-1), { type: 'ping' })

    first.close()
    mock.timers.tick(1000)
    const second = sockets.at(-1)
    second.open()
    mock.timers.tick(20000)
    assert.equal(first.sent.length, 2)
    assert.deepEqual(second.sent.map(message => message.type), ['hello', 'ping'])

    client.disconnect()
    mock.timers.tick(60000)
    assert.equal(second.sent.length, 2)
    assert.equal(sockets.length, 2)
})

test('backs off exponentially, caps retries, and resets delay after a successful open', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()

    for (const delay of [1000, 2000, 4000, 8000, 15000, 15000]) {
        const count = sockets.length
        sockets.at(-1).close()
        assert.equal(client.getStatus(), 'reconnecting')
        mock.timers.tick(delay - 1)
        assert.equal(sockets.length, count)
        mock.timers.tick(1)
        assert.equal(sockets.length, count + 1)
    }

    const recovered = sockets.at(-1)
    recovered.open()
    assert.deepEqual(recovered.sent, [{ type: 'hello', peer_id: 'device-id', display_name: 'Alex' }])
    recovered.close()
    mock.timers.tick(1000)
    assert.equal(sockets.length, 8)
    client.disconnect()
})

test('explicit disconnect cancels retries and ignores callbacks from obsolete sockets', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()
    const [socket] = sockets
    const lateOpen = socket.onopen
    const lateClose = socket.onclose
    socket.close()
    client.disconnect()
    lateOpen()
    lateClose()
    mock.timers.tick(60000)
    assert.equal(sockets.length, 1)
    assert.equal(client.getStatus(), 'disconnected')

    client.connect()
    assert.equal(sockets.length, 2)
    client.disconnect()
    assert.equal(sockets[1].readyState, 3)
    assert.equal(client.getStatus(), 'disconnected')
})

test('updates display name live and reuses it on reconnect', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()
    const [first] = sockets
    first.open()

    assert.equal(client.setDisplayName('  '), false)
    assert.equal(client.setDisplayName('  Jordan  '), true)
    assert.deepEqual(first.sent.at(-1), { type: 'set_display_name', display_name: 'Jordan' })

    first.close()
    mock.timers.tick(1000)
    const second = sockets.at(-1)
    second.open()
    assert.deepEqual(second.sent[0], { type: 'hello', peer_id: 'device-id', display_name: 'Jordan' })
    client.disconnect()
})

test('tracks welcome state, retries reconnect backoff immediately, and supports explicit reconnect', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()
    const [first] = sockets
    assert.equal(client.isWelcomed(), false)

    first.open()
    assert.equal(client.isWelcomed(), false)
    first.receive(JSON.stringify({ type: 'welcome', peer_id: 'device-id', history: [], room: { participant_count: 0, participant_names: [] } }))
    assert.equal(client.isWelcomed(), true)

    first.close()
    assert.equal(client.isWelcomed(), false)
    assert.equal(client.getStatus(), 'reconnecting')
    client.retryNow()
    assert.equal(sockets.length, 2)

    const second = sockets[1]
    second.open()
    second.receive(JSON.stringify({ type: 'welcome', peer_id: 'device-id', history: [], room: { participant_count: 0, participant_names: [] } }))
    assert.equal(client.isWelcomed(), true)

    client.reconnect()
    assert.equal(second.readyState, 3)
    assert.equal(client.isWelcomed(), false)
    assert.equal(sockets.length, 3)

    const third = sockets[2]
    third.open()
    assert.equal(client.getStatus(), 'connected')
    assert.equal(client.isWelcomed(), false)
    client.disconnect()
    client.retryNow()
    client.reconnect()
    assert.equal(sockets.length, 3)
})

test('reconnects when heartbeat ping receives no pong within timeout and stays open when pong arrives', ({ mock }) => {
    const { client, sockets } = createHarness(mock)
    client.connect()
    const [first] = sockets
    first.open()

    mock.timers.tick(20000)
    assert.deepEqual(first.sent.at(-1), { type: 'ping' })
    first.receive(JSON.stringify({ type: 'pong' }))
    mock.timers.tick(8000)
    assert.equal(client.getStatus(), 'connected')
    assert.equal(sockets.length, 1)

    mock.timers.tick(12000)
    assert.deepEqual(first.sent.at(-1), { type: 'ping' })
    mock.timers.tick(7999)
    assert.equal(client.getStatus(), 'connected')
    mock.timers.tick(1)
    assert.equal(client.getStatus(), 'reconnecting')
    assert.equal(first.readyState, 3)

    mock.timers.tick(1000)
    assert.equal(sockets.length, 2)
    client.disconnect()
})
