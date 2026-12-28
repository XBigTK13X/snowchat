import test from 'node:test'
import assert from 'node:assert/strict'
import { RoomSessionController, isForegroundState } from '../room-session.js'

function createFakeTrack(kind, deviceId = `${kind}-1`) {
    return {
        kind,
        id: `${kind}-track-${Math.random().toString(16).slice(2, 8)}`,
        enabled: true,
        readyState: 'live',
        stopped: false,
        stop() {
            this.stopped = true
            this.readyState = 'ended'
        },
        getSettings() {
            return { deviceId }
        }
    }
}

function createFakeStream(tracks) {
    const list = [...tracks]
    return {
        released: false,
        getTracks() {
            return [...list]
        },
        getVideoTracks() {
            return list.filter(track => track.kind === 'video')
        },
        addTrack(track) {
            list.push(track)
        },
        removeTrack(track) {
            const idx = list.indexOf(track)
            if (idx >= 0) list.splice(idx, 1)
        },
        release() {
            this.released = true
        }
    }
}

function createMockWebRtcRuntime() {
    class MockPeerConnection {
        signalingState = 'stable'
        iceConnectionState = 'new'
        connectionState = 'new'
        localDescription = null
        remoteDescription = null
        closed = false
        senders = []

        addTrack(track) {
            this.senders.push({
                track,
                replaceTrack: async nextTrack => {
                    this.senders[0].track = nextTrack
                }
            })
        }

        addTransceiver() {}

        getSenders() {
            return this.senders
        }

        async createOffer() {
            return { type: 'offer', sdp: 'v=0' }
        }

        async createAnswer() {
            return { type: 'answer', sdp: 'v=0' }
        }

        async setLocalDescription(description) {
            this.localDescription = description
        }

        async setRemoteDescription(description) {
            this.remoteDescription = description
        }

        async addIceCandidate() {}

        close() {
            this.closed = true
        }
    }

    return {
        RTCPeerConnection: MockPeerConnection,
        RTCSessionDescription: class {
            constructor(init) {
                Object.assign(this, init)
            }
        },
        RTCIceCandidate: class {
            constructor(init) {
                Object.assign(this, init)
            }
        }
    }
}

function createMockWsClient() {
    const messageListeners = new Set()
    const statusListeners = new Set()
    const sent = []
    let status = 'disconnected'
    let welcomed = false
    let reconnectCalls = 0

    return {
        peerId: 'local-peer',
        sent,
        get reconnectCalls() {
            return reconnectCalls
        },
        getStatus() {
            return status
        },
        isWelcomed() {
            return status === 'connected' && welcomed
        },
        send(payload) {
            if (status !== 'connected') return false
            sent.push(payload)
            return true
        },
        subscribe(handler) {
            messageListeners.add(handler)
            return () => messageListeners.delete(handler)
        },
        subscribeStatus(handler) {
            statusListeners.add(handler)
            return () => statusListeners.delete(handler)
        },
        reconnect() {
            reconnectCalls += 1
            welcomed = false
            status = 'reconnecting'
            for (const handler of [...statusListeners]) handler(status)
        },
        emitStatus(nextStatus) {
            status = nextStatus
            if (nextStatus !== 'connected') welcomed = false
            for (const handler of [...statusListeners]) handler(nextStatus)
        },
        emitMessage(message) {
            if (message.type === 'welcome') welcomed = true
            for (const handler of [...messageListeners]) handler(message)
        }
    }
}

function createMockMediaAdapter(overrides = {}) {
    const streams = []
    const stoppedStreams = []
    const acquireCalls = []

    const adapter = {
        streams,
        stoppedStreams,
        acquireCalls,
        getWebRtcRuntime() {
            return createMockWebRtcRuntime()
        },
        async acquireLocalStream({ audio, video }) {
            acquireCalls.push({ audio, video })
            const tracks = []
            if (audio) tracks.push(createFakeTrack('audio'))
            if (video) tracks.push(createFakeTrack('video'))
            const stream = createFakeStream(tracks)
            streams.push(stream)
            return stream
        },
        async selectLocalCamera() {
            return null
        },
        stopLocalStream(stream) {
            if (!stream) return
            stoppedStreams.push(stream)
            for (const track of stream.getTracks()) track.stop()
        },
        ...overrides
    }
    return adapter
}

async function flushMicrotasks() {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
}

test('auto-joins in foreground once welcomed and does not re-join if already in room', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const states = []
    const client = createMockWsClient()
    const mediaAdapter = createMockMediaAdapter()
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active',
        onStateChange: state => states.push(state)
    })

    assert.equal(isForegroundState('active'), true)
    assert.equal(isForegroundState('background'), false)
    assert.equal(isForegroundState('inactive'), false)

    controller.setClient(client)
    await flushMicrotasks()
    assert.equal(mediaAdapter.acquireCalls.length, 1)
    assert.equal(client.sent.length, 0)

    client.emitStatus('connected')
    assert.equal(client.sent.length, 0)

    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    assert.deepEqual(client.sent, [{ type: 'room_join', media: { audio: true, video: true }, notify: true }])

    client.emitMessage({ type: 'room_joined', peers: [] })
    assert.equal(states.at(-1).callStatus, 'in_call')

    controller.setAppState('active')
    await flushMicrotasks()
    assert.equal(client.sent.length, 1)
    assert.equal(mediaAdapter.acquireCalls.length, 1)

    controller.destroy()
})

test('does not join in background, joins on foreground, leaves on background, and rejoins on foreground', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const states = []
    const client = createMockWsClient()
    const mediaAdapter = createMockMediaAdapter()
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'background',
        onStateChange: state => states.push(state)
    })

    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    controller.setClient(client)
    await flushMicrotasks()

    assert.equal(mediaAdapter.acquireCalls.length, 0)
    assert.equal(client.sent.length, 0)

    controller.setAppState('active')
    await flushMicrotasks()
    assert.equal(mediaAdapter.acquireCalls.length, 1)
    assert.deepEqual(client.sent, [{ type: 'room_join', media: { audio: true, video: true }, notify: true }])
    client.emitMessage({ type: 'room_joined', peers: [] })
    assert.equal(states.at(-1).callStatus, 'in_call')

    controller.setAppState('background')
    assert.deepEqual(client.sent.at(-1), { type: 'room_leave' })
    assert.equal(mediaAdapter.stoppedStreams.length, 1)
    assert.equal(states.at(-1).inCall, false)

    controller.setAppState('active')
    await flushMicrotasks()
    assert.equal(mediaAdapter.acquireCalls.length, 2)
    assert.deepEqual(client.sent.at(-1), { type: 'room_join', media: { audio: true, video: true }, notify: true })
    client.emitMessage({ type: 'room_joined', peers: [] })
    assert.equal(states.at(-1).callStatus, 'in_call')

    controller.destroy()
})

test('handles transient background during permission prompt without dropping stream, but leaves if still backgrounded', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    let resolveMedia
    const client = createMockWsClient()
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })

    const mediaAdapter = createMockMediaAdapter({
        acquireLocalStream() {
            return new Promise(resolve => {
                resolveMedia = resolve
            })
        }
    })
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active',
        backgroundGraceMs: 300
    })

    controller.setClient(client)
    controller.setAppState('background')
    const firstStream = createFakeStream([createFakeTrack('audio'), createFakeTrack('video')])
    resolveMedia(firstStream)
    await flushMicrotasks()

    assert.equal(client.sent.length, 0)
    assert.equal(mediaAdapter.stoppedStreams.length, 0)

    controller.setAppState('active')
    assert.deepEqual(client.sent, [{ type: 'room_join', media: { audio: true, video: true }, notify: true }])
    client.emitMessage({ type: 'room_joined', peers: [] })

    controller.setAppState('background')
    controller.setAppState('active')
    controller.setAppState('background')
    const secondStream = createFakeStream([createFakeTrack('audio'), createFakeTrack('video')])
    resolveMedia(secondStream)
    await flushMicrotasks()

    mock.timers.tick(300)
    assert.equal(mediaAdapter.stoppedStreams.includes(secondStream), true)
    assert.equal(client.sent.filter(item => item.type === 'room_join').length, 1)

    controller.destroy()
})

test('retries unacknowledged room_join and reconnects stale socket if still unacknowledged', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const client = createMockWsClient()
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    const mediaAdapter = createMockMediaAdapter()
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active',
        joinAckTimeoutMs: 3000
    })

    controller.setClient(client)
    await flushMicrotasks()
    assert.equal(client.sent.filter(item => item.type === 'room_join').length, 1)

    mock.timers.tick(3000)
    assert.equal(client.sent.filter(item => item.type === 'room_join').length, 2)
    assert.equal(client.reconnectCalls, 0)

    mock.timers.tick(3000)
    assert.equal(client.reconnectCalls, 1)

    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    assert.equal(client.sent.filter(item => item.type === 'room_join').length, 3)

    client.emitMessage({ type: 'room_joined', peers: [] })
    mock.timers.tick(10000)
    assert.equal(client.sent.filter(item => item.type === 'room_join').length, 3)
    assert.equal(client.reconnectCalls, 1)

    controller.destroy()
})

test('retries failed join setup while in foreground and stops retrying in background', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const errors = []
    let failCount = 1
    const client = createMockWsClient()
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    const mediaAdapter = createMockMediaAdapter({
        getWebRtcRuntime() {
            if (failCount > 0) {
                failCount -= 1
                throw new Error('WebRTC unavailable')
            }
            return createMockWebRtcRuntime()
        }
    })
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active',
        joinRetryDelayMs: 2500,
        onErrorChange: message => errors.push(message)
    })

    controller.setClient(client)
    await flushMicrotasks()
    assert.equal(errors.at(-1), 'WebRTC unavailable')
    assert.equal(client.sent.length, 0)

    mock.timers.tick(2500)
    await flushMicrotasks()
    assert.deepEqual(client.sent, [{ type: 'room_join', media: { audio: true, video: true }, notify: true }])

    controller.destroy()
})

test('rejoins with notify false after websocket disconnect and reconnect', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const client = createMockWsClient()
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    const mediaAdapter = createMockMediaAdapter()
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active'
    })

    controller.setClient(client)
    await flushMicrotasks()
    assert.deepEqual(client.sent[0], { type: 'room_join', media: { audio: true, video: true }, notify: true })
    client.emitMessage({ type: 'room_joined', peers: [] })

    client.emitStatus('reconnecting')
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    assert.deepEqual(client.sent[1], { type: 'room_join', media: { audio: true, video: true }, notify: false })

    controller.destroy()
})

test('applies deep link media flags before joining and while already in room', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const client = createMockWsClient()
    client.emitStatus('connected')
    client.emitMessage({ type: 'welcome', peer_id: 'local-peer', history: [], room: { participant_count: 0, participant_names: [] } })
    const mediaAdapter = createMockMediaAdapter()
    const controller = new RoomSessionController({
        mediaAdapter,
        initialAppState: 'active'
    })

    controller.applyDeepLink({ initialAudio: true, initialVideo: false })
    controller.setClient(client)
    await flushMicrotasks()
    assert.deepEqual(mediaAdapter.acquireCalls[0], { audio: true, video: false })
    assert.deepEqual(client.sent[0], { type: 'room_join', media: { audio: true, video: false }, notify: true })
    client.emitMessage({ type: 'room_joined', peers: [] })

    controller.applyDeepLink({ initialAudio: false, initialVideo: undefined })
    await flushMicrotasks()
    assert.deepEqual(client.sent.at(-1), { type: 'media_state', media: { audio: false, video: false } })

    controller.destroy()
})
