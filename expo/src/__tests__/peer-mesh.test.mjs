import assert from 'node:assert/strict'
import test from 'node:test'
import { PeerMeshManager } from '../webrtc/peer-mesh.js'
import { videoEncodingLimits } from '../webrtc/video-config.js'

const roomId = 'family'

function createHarness() {
    const connections = []
    const sent = []
    const errors = []
    const peers = new Map()
    const snapshots = new Map()
    const timers = new Map()
    let tick = 0
    let timerId = 0

    class MockPeerConnection {
        signalingState = 'stable'
        iceConnectionState = 'new'
        connectionState = 'new'
        localDescription = null
        remoteDescription = null
        offerOptions = []
        candidates = []
        senders = []
        transceivers = []
        rollbacks = 0
        restartCalls = 0

        constructor(config) {
            this.config = config
            connections.push(this)
        }

        addTrack(track, stream) {
            const sender = {
                track,
                stream,
                parameters: { encodings: [{ active: true }], degradationPreference: null },
                setParametersCalls: 0,
                getParameters() {
                    return {
                        degradationPreference: this.parameters.degradationPreference,
                        encodings: this.parameters.encodings.map(encoding => ({ ...encoding }))
                    }
                },
                async setParameters(nextParameters) {
                    this.setParametersCalls += 1
                    this.parameters = {
                        degradationPreference: nextParameters.degradationPreference ?? null,
                        encodings: nextParameters.encodings.map(encoding => ({ ...encoding }))
                    }
                },
                async replaceTrack(replacement) {
                    this.track = replacement
                }
            }
            this.senders.push(sender)
        }

        getSenders() {
            return this.senders
        }

        addTransceiver(kind, options) {
            this.transceivers.push({ kind, ...options })
        }

        async createOffer(options) {
            assert.equal(this.signalingState, 'stable')
            this.offerOptions.push(options)
            return { type: 'offer', sdp: `offer-${connections.indexOf(this)}-${this.offerOptions.length}` }
        }

        async createAnswer() {
            assert.equal(this.signalingState, 'have-remote-offer')
            return { type: 'answer', sdp: `answer-to-${this.remoteDescription.sdp}` }
        }

        async setLocalDescription(description) {
            if (description.type === 'rollback') {
                assert.equal(this.signalingState, 'have-local-offer')
                this.rollbacks += 1
                this.signalingState = 'stable'
                this.localDescription = null
                return
            }

            assert.equal(this.signalingState, description.type === 'offer' ? 'stable' : 'have-remote-offer')
            this.localDescription = description
            this.signalingState = description.type === 'offer' ? 'have-local-offer' : 'stable'
            const candidate = { candidate: `candidate-for-${description.sdp}`, sdpMid: '0', sdpMLineIndex: 0 }
            this.onicecandidate?.({ candidate: { toJSON: () => candidate } })
            this.onicecandidate?.({ candidate: null })
        }

        async setRemoteDescription(description) {
            assert.equal(this.signalingState, description.type === 'offer' ? 'stable' : 'have-local-offer')
            this.remoteDescription = description
            this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable'
        }

        async addIceCandidate(candidate) {
            assert.ok(this.remoteDescription)
            this.candidates.push(candidate ? { ...candidate } : null)
        }

        restartIce() {
            this.restartCalls += 1
        }

        close() {
            this.signalingState = 'closed'
        }

        setIceState(state) {
            this.iceConnectionState = state
            this.oniceconnectionstatechange?.()
        }
    }

    class MockRtcValue {
        constructor(value) {
            Object.assign(this, value)
        }
    }

    const addManager = (localPeerId, localStream) => {
        const manager = new PeerMeshManager({
            localPeerId,
            localStream,
            webrtcRuntime: {
                RTCPeerConnection: MockPeerConnection,
                RTCSessionDescription: MockRtcValue,
                RTCIceCandidate: MockRtcValue
            },
            sendSignal: payload => sent.push({ ...payload, from_peer_id: localPeerId }),
            onPeersChanged: snapshot => snapshots.set(localPeerId, snapshot),
            onError: error => errors.push(error),
            timers: {
                setTimeout(callback, delay) {
                    timerId += 1
                    timers.set(timerId, { callback, at: tick + delay })
                    return timerId
                },
                clearTimeout(id) {
                    timers.delete(id)
                }
            }
        })
        peers.set(localPeerId, manager)
        return manager
    }

    const relay = async () => {
        while (sent.length) {
            const { target_peer_id, ...message } = sent.shift()
            await peers.get(target_peer_id).handleSignal(message)
        }
        assert.deepEqual(errors, [])
    }

    const advance = async duration => {
        const end = tick + duration
        while (timers.size) {
            const [id, timer] = [...timers].sort((first, second) => first[1].at - second[1].at)[0]
            if (timer.at > end) break
            tick = timer.at
            timers.delete(id)
            timer.callback()
            await new Promise(resolve => setImmediate(resolve))
        }
        tick = end
    }

    return { addManager, connections, sent, errors, snapshots, timers, relay, advance }
}

function peerInfo(peerId) {
    return { peer_id: peerId, display_name: peerId, media: { audio: true, video: false } }
}

function inbound(fromPeerId, type, fields) {
    return { type, from_peer_id: fromPeerId, ...fields }
}

function incomingAnswer(manager) {
    return manager.handleSignal(inbound('remote', 'signal_answer', { description: { type: 'answer', sdp: 'remote-answer' } }))
}

test('three peers create a full mesh with host ICE, local tracks, remote streams and media state', async () => {
    const harness = createHarness()
    const tracks = [{ kind: 'audio', enabled: true }, { kind: 'video', enabled: true }]
    const stream = { getTracks: () => tracks }
    const alex = harness.addManager('alex', stream)
    const sam = harness.addManager('sam', stream)
    const pat = harness.addManager('pat', stream)

    alex.addPeer(peerInfo('sam'))
    await sam.addPeer(peerInfo('alex'), true)
    await harness.relay()

    alex.addPeer(peerInfo('pat'))
    sam.addPeer(peerInfo('pat'))
    await Promise.all([pat.addPeer(peerInfo('alex'), true), pat.addPeer(peerInfo('sam'), true)])
    await harness.relay()

    assert.equal(harness.connections.length, 6)
    for (const connection of harness.connections) {
        assert.deepEqual(connection.config, { iceServers: [] })
        assert.equal(connection.signalingState, 'stable')
        assert.deepEqual(connection.senders.map(sender => sender.track), tracks)
        assert.ok(connection.senders.every(sender => sender.stream === stream))
        assert.equal(connection.candidates[0].candidate, `candidate-for-${connection.remoteDescription.sdp}`)
        assert.equal(connection.candidates[1], null)
    }

    assert.deepEqual(harness.snapshots.get('alex').map(peer => peer.peerId), ['sam', 'pat'])
    const remoteStream = { id: 'sam-stream' }
    harness.connections[0].ontrack({ streams: [remoteStream] })
    harness.connections[0].setIceState('connected')
    alex.updatePeerMedia('sam', { audio: false, video: true })
    alex.updatePeerName('sam', 'Samantha')
    assert.deepEqual(harness.snapshots.get('alex')[0], {
        peerId: 'sam', displayName: 'Samantha', stream: remoteStream, audio: false, video: true, iceState: 'connected'
    })
    assert.equal(alex.setLocalTrackEnabled('video', false), true)
    assert.equal(tracks[1].enabled, false)
    assert.equal(tracks[0].enabled, true)

    for (const manager of [alex, sam, pat]) manager.destroy()
    assert.ok(harness.connections.every(connection => connection.signalingState === 'closed'))
})

test('queues early ICE and drains in order after either a remote offer or an answer', async () => {
    for (const type of ['offer', 'answer']) {
        const harness = createHarness()
        const manager = harness.addManager('local')
        await manager.addPeer(peerInfo('remote'), type === 'answer')
        const [connection] = harness.connections
        const early = [
            { candidate: 'first', sdpMid: '0', sdpMLineIndex: 0 },
            { candidate: 'second', sdpMid: '0', sdpMLineIndex: 0 },
            null
        ]
        for (const candidate of early) await manager.handleSignal(inbound('remote', 'signal_ice', { candidate }))
        assert.deepEqual(connection.candidates, [])
        await manager.handleSignal(inbound('remote', `signal_${type}`, { description: { type, sdp: 'remote-sdp' } }))
        assert.deepEqual(connection.candidates, early)
        assert.deepEqual(harness.errors, [])
        manager.destroy()
    }
})

test('resolves simultaneous offers with one rollback and ignores ICE for the colliding offer', async () => {
    const harness = createHarness()
    const polite = harness.addManager('alex')
    const impolite = harness.addManager('sam')
    await Promise.all([polite.addPeer(peerInfo('sam'), true), impolite.addPeer(peerInfo('alex'), true)])
    await harness.relay()

    const [politeConnection, impoliteConnection] = harness.connections
    assert.equal(politeConnection.rollbacks, 1)
    assert.equal(impoliteConnection.rollbacks, 0)
    assert.equal(politeConnection.signalingState, 'stable')
    assert.equal(impoliteConnection.signalingState, 'stable')
    assert.equal(politeConnection.remoteDescription.type, 'offer')
    assert.equal(impoliteConnection.remoteDescription.type, 'answer')
    assert.deepEqual(impoliteConnection.candidates.map(candidate => candidate?.candidate ?? null), [
        `candidate-for-${impoliteConnection.remoteDescription.sdp}`, null
    ])
    polite.destroy()
    impolite.destroy()
})

test('waits through transient disconnects and restarts when disconnected after the grace period', async () => {
    const harness = createHarness()
    const manager = harness.addManager('local')
    manager.addPeer(peerInfo('remote'))
    const [connection] = harness.connections

    connection.setIceState('disconnected')
    assert.equal(harness.timers.size, 1)
    await harness.advance(2499)
    assert.equal(harness.sent.length, 0)
    connection.setIceState('connected')
    assert.equal(harness.timers.size, 0)
    await harness.advance(1)
    assert.equal(harness.sent.length, 0)

    connection.setIceState('disconnected')
    await harness.advance(2500)
    assert.equal(connection.restartCalls, 1)
    assert.deepEqual(connection.offerOptions, [{ iceRestart: true }])
    assert.equal(harness.sent[0].type, 'signal_offer')
    assert.equal(harness.sent[0].ice_restart, true)
    assert.deepEqual(harness.errors, [])
    manager.destroy()
})

test('failure replaces the disconnect grace timer, backs off, caps retries and resets on recovery', async () => {
    const harness = createHarness()
    const manager = harness.addManager('local')
    manager.addPeer(peerInfo('remote'))
    const [connection] = harness.connections

    connection.setIceState('disconnected')
    connection.setIceState('failed')
    connection.onconnectionstatechange()
    await incomingAnswer(manager)
    assert.equal(connection.restartCalls, 1)
    assert.equal(harness.sent[0].ice_restart, true)

    for (const [attempt, delay] of [2500, 5000, 10000, 20000].entries()) {
        await harness.advance(delay - 1)
        assert.equal(connection.restartCalls, attempt + 1)
        await harness.advance(1)
        assert.equal(connection.restartCalls, attempt + 2)
        await incomingAnswer(manager)
    }

    assert.equal(harness.timers.size, 0)
    await harness.advance(60000)
    assert.equal(connection.restartCalls, 5)
    connection.setIceState('completed')
    connection.setIceState('failed')
    await incomingAnswer(manager)
    assert.equal(connection.restartCalls, 6)
    assert.deepEqual(harness.errors, [])
    manager.destroy()
    assert.equal(harness.timers.size, 0)
})

test('uses connection state fallback and closes removed and destroyed peers with pending recovery', async () => {
    const harness = createHarness()
    const manager = harness.addManager('local')
    manager.addPeer(peerInfo('remote'))
    await manager.addPeer(peerInfo('other'), true)
    const [first, second] = harness.connections

    first.connectionState = 'disconnected'
    first.onconnectionstatechange()
    second.setIceState('disconnected')
    assert.equal(harness.timers.size, 2)
    manager.removePeer('remote')
    assert.equal(first.signalingState, 'closed')
    assert.equal(harness.timers.size, 1)
    assert.equal(first.onconnectionstatechange, null)

    const offer = manager.handleSignal(inbound('other', 'signal_answer', { description: { type: 'answer', sdp: 'late' } }))
    manager.destroy()
    await offer
    assert.equal(second.signalingState, 'closed')
    assert.equal(second.remoteDescription, null)
    assert.equal(second.onicecandidate, null)
    assert.equal(harness.timers.size, 0)
    await harness.advance(60000)
    assert.equal(first.restartCalls + second.restartCalls, 0)
    assert.deepEqual(harness.snapshots.get('local'), [])
    assert.deepEqual(harness.errors, [])
})

test('receive-only joins can add a camera later and replace it without another offer', async () => {
    const harness = createHarness()
    const manager = harness.addManager('local')
    await manager.addPeer(peerInfo('remote'), true)
    const [connection] = harness.connections
    assert.deepEqual(connection.transceivers, [
        { kind: 'audio', direction: 'recvonly' },
        { kind: 'video', direction: 'recvonly' }
    ])

    const camera = { kind: 'video', enabled: true }
    const tracks = new Set([camera])
    const stream = {
        getTracks: () => [...tracks],
        addTrack: track => tracks.add(track),
        removeTrack: track => tracks.delete(track)
    }
    manager.addLocalTrack(camera, stream)
    await incomingAnswer(manager)
    assert.equal(connection.offerOptions.length, 2)
    assert.equal(connection.senders[0].track, camera)

    const replacement = { kind: 'video', enabled: true }
    await manager.replaceLocalTrack(camera, replacement)
    assert.equal(connection.senders[0].track, replacement)
    assert.deepEqual(stream.getTracks(), [replacement])
    assert.equal(connection.offerOptions.length, 2)
    assert.equal(connection.senders[0].parameters.encodings[0].maxBitrate, videoEncodingLimits.maxBitrate)
    assert.equal(connection.senders[0].parameters.encodings[0].maxFramerate, videoEncodingLimits.maxFramerate)
    assert.equal(connection.senders[0].parameters.degradationPreference, videoEncodingLimits.degradationPreference)
    assert.deepEqual(harness.errors, [])
    manager.destroy()
})

test('recovers from unanswered restart offers, connectionState failure, and empty ICE candidates', async () => {
    const harness = createHarness()
    const videoTrack = { kind: 'video', enabled: true }
    const stream = { getTracks: () => [videoTrack] }
    const manager = harness.addManager('local', stream)
    await manager.addPeer(peerInfo('remote'), true)
    const [connection] = harness.connections

    await incomingAnswer(manager)
    assert.equal(connection.senders[0].parameters.encodings[0].maxBitrate, videoEncodingLimits.maxBitrate)

    await manager.handleSignal(inbound('remote', 'signal_ice', { candidate: { candidate: '', sdpMid: null, sdpMLineIndex: null } }))
    assert.equal(connection.candidates.at(-1), null)

    connection.setIceState('connected')
    connection.connectionState = 'failed'
    connection.onconnectionstatechange()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(connection.restartCalls, 1)
    assert.equal(connection.signalingState, 'have-local-offer')

    await harness.advance(2500)
    assert.equal(connection.rollbacks, 1)
    assert.equal(connection.restartCalls, 2)
    assert.deepEqual(harness.errors, [])
    manager.destroy()
})
