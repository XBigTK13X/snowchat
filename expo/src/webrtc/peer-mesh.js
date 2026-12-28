import { applyVideoSenderLimits } from './video-config.js'

const mediaKinds = ['audio', 'video']
const maxRestartAttempts = 5
const connectedStates = new Set(['connected', 'completed'])
const restartStates = new Set(['disconnected', 'failed'])

export class PeerMeshManager {
    #peers = new Map()
    #destroyed = false

    constructor({
        localPeerId, localStream, webrtcRuntime, sendSignal,
        onPeersChanged, onError, timers = globalThis, disconnectGraceMs = 2500, restartDelayMs = 2500
    }) {
        Object.assign(this, {
            localPeerId, localStream, webrtcRuntime, sendSignal,
            onPeersChanged, onError, timers, disconnectGraceMs, restartDelayMs
        })
    }

    addPeer(peerInfo, shouldInitiateOffer = false) {
        const { peer_id: peerId, display_name: displayName, media } = peerInfo
        if (this.#destroyed || !peerId || peerId === this.localPeerId || this.#peers.has(peerId)) return

        const connection = new this.webrtcRuntime.RTCPeerConnection({ iceServers: [] })
        const peer = {
            connection,
            info: { peerId, displayName, stream: null, audio: media?.audio, video: media?.video, iceState: 'new' },
            isPolite: this.localPeerId < peerId,
            makingOffer: false,
            ignoreOffer: false,
            needsOffer: false,
            started: shouldInitiateOffer,
            remoteCandidates: [],
            localCandidates: [],
            descriptionSent: false,
            operations: Promise.resolve(),
            restartTimer: null,
            restartAttempts: 0,
            restartQueued: false
        }
        this.#peers.set(peerId, peer)

        connection.onicecandidate = ({ candidate }) => {
            if (!this.#hasPeer(peer)) return

            const payload = { type: 'signal_ice', candidate: candidate?.toJSON?.() ?? candidate ?? null }
            if (peer.descriptionSent) this.#send(peer, payload)
            else peer.localCandidates.push(payload)
        }
        connection.ontrack = ({ streams }) => {
            if (!this.#hasPeer(peer) || !streams?.[0]) return
            peer.info.stream = streams[0]
            this.#publishPeers()
        }
        connection.oniceconnectionstatechange = () => this.#updateIceState(peer)
        connection.onconnectionstatechange = () => this.#updateIceState(peer)
        connection.onsignalingstatechange = () => {
            if (connection.signalingState !== 'stable') return
            this.#enqueue(peer, () => this.#continueNegotiation(peer))
        }

        try {
            const tracks = this.localStream?.getTracks() ?? []
            for (const track of tracks) connection.addTrack(track, this.localStream)
            if (shouldInitiateOffer) {
                for (const kind of mediaKinds) {
                    if (!tracks.some(track => track.kind === kind)) {
                        connection.addTransceiver(kind, { direction: 'recvonly' })
                    }
                }
            }
        } catch (error) {
            this.removePeer(peerId)
            this.onError?.(error)
            return
        }

        this.#publishPeers()
        if (shouldInitiateOffer) return this.#enqueue(peer, () => this.#makeOffer(peer))
    }

    removePeer(peerId) {
        const peer = this.#peers.get(peerId)
        if (!peer) return

        this.#peers.delete(peerId)
        this.#closePeer(peer)
        this.#publishPeers()
    }

    updatePeerMedia(peerId, { audio, video }) {
        const peer = this.#peers.get(peerId)
        if (!peer) return
        Object.assign(peer.info, { audio, video })
        this.#publishPeers()
    }

    updatePeerName(peerId, displayName) {
        const peer = this.#peers.get(peerId)
        if (!peer || typeof displayName !== 'string' || !displayName.trim()) return
        peer.info.displayName = displayName.trim()
        this.#publishPeers()
    }

    handleSignal(message) {
        const peer = this.#peers.get(message.from_peer_id)
        if (!peer) return

        return this.#enqueue(peer, async () => {
            const { connection } = peer
            if (message.type === 'signal_ice') {
                if (peer.ignoreOffer) return
                if (connection.remoteDescription) await this.#addCandidate(peer, message.candidate)
                else peer.remoteCandidates.push(message.candidate)
                return
            }

            const isOffer = message.type === 'signal_offer'
            const isAnswer = message.type === 'signal_answer'
            if (!isOffer && !isAnswer) return
            if (isAnswer && connection.signalingState !== 'have-local-offer') return

            const collision = isOffer && (peer.makingOffer || connection.signalingState !== 'stable')
            peer.ignoreOffer = collision && !peer.isPolite
            if (peer.ignoreOffer) {
                peer.remoteCandidates.length = 0
                return
            }

            if (collision && connection.signalingState === 'have-local-offer') {
                await connection.setLocalDescription({ type: 'rollback' })
                if (!this.#hasPeer(peer)) return
            }

            const { RTCSessionDescription } = this.webrtcRuntime
            await connection.setRemoteDescription(new RTCSessionDescription(message.description))
            if (!this.#hasPeer(peer)) return
            for (const candidate of peer.remoteCandidates.splice(0)) {
                await this.#addCandidate(peer, candidate)
                if (!this.#hasPeer(peer)) return
            }

            if (isOffer) {
                peer.started = true
                const answer = await connection.createAnswer()
                if (!this.#hasPeer(peer)) return
                this.#bufferLocalCandidates(peer)
                await this.#sendDescription(peer, answer, { type: 'signal_answer' })
            }

            await this.#continueNegotiation(peer)
        })
    }

    triggerIceRestart(peerId) {
        const peer = this.#peers.get(peerId)
        if (peer) return this.#restart(peer, false)
    }

    setLocalTrackEnabled(kind, enabled) {
        let found = false
        for (const track of this.localStream?.getTracks() ?? []) {
            if (track.kind !== kind || track.readyState === 'ended') continue
            track.enabled = enabled
            found = true
        }
        return found
    }

    addLocalTrack(track, stream) {
        this.localStream = stream
        for (const peer of this.#peers.values()) {
            try {
                peer.connection.addTrack(track, stream)
            } catch (error) {
                this.onError?.(error)
                continue
            }
            if (!peer.started) continue
            peer.needsOffer = true
            this.#enqueue(peer, () => this.#continueNegotiation(peer))
        }
    }

    async replaceLocalTrack(previousTrack, track) {
        const stream = this.localStream
        const replace = async (oldTrack, newTrack) => {
            const operations = []
            for (const peer of this.#peers.values()) {
                for (const sender of peer.connection.getSenders()) {
                    if (sender.track !== oldTrack) continue
                    operations.push(sender.replaceTrack(newTrack).catch(error => {
                        if (this.#hasPeer(peer)) throw error
                    }))
                }
            }
            return Promise.allSettled(operations)
        }

        stream.addTrack(track)
        stream.removeTrack(previousTrack)
        const results = await replace(previousTrack, track)
        const failure = results.find(result => result.status === 'rejected')
        if (failure && !this.#destroyed) {
            stream.addTrack(previousTrack)
            stream.removeTrack(track)
            await replace(track, previousTrack)
            throw failure.reason
        }

        if (!this.#destroyed && track?.kind === 'video') {
            for (const peer of this.#peers.values()) {
                await applyVideoSenderLimits(peer.connection)
            }
        }
    }

    destroy() {
        this.#destroyed = true
        for (const peer of this.#peers.values()) this.#closePeer(peer)
        this.#peers.clear()
        this.#publishPeers()
    }

    #closePeer(peer) {
        this.#clearRestartTimer(peer)
        const { connection } = peer
        connection.onicecandidate = null
        connection.ontrack = null
        connection.oniceconnectionstatechange = null
        connection.onconnectionstatechange = null
        connection.onsignalingstatechange = null
        connection.close()
    }

    #hasPeer(peer) {
        return this.#peers.get(peer.info.peerId) === peer
    }

    #publishPeers() {
        this.onPeersChanged?.(Array.from(this.#peers.values(), peer => ({ ...peer.info })))
    }

    #enqueue(peer, operation) {
        peer.operations = peer.operations.then(async () => {
            if (this.#hasPeer(peer)) await operation()
        }).catch(error => {
            if (this.#hasPeer(peer)) this.onError?.(error)
        })
        return peer.operations
    }

    #send(peer, payload) {
        this.sendSignal({ ...payload, target_peer_id: peer.info.peerId })
    }

    #bufferLocalCandidates(peer) {
        peer.descriptionSent = false
        peer.localCandidates.length = 0
    }

    async #sendDescription(peer, description, payload) {
        await peer.connection.setLocalDescription(description)
        if (!this.#hasPeer(peer)) return
        const { type, sdp } = peer.connection.localDescription ?? description
        this.#send(peer, { ...payload, description: { type, sdp } })
        peer.descriptionSent = true
        for (const candidate of peer.localCandidates.splice(0)) this.#send(peer, candidate)
    }

    async #makeOffer(peer, iceRestart = false) {
        const { connection } = peer
        if (connection.signalingState !== 'stable') return

        peer.makingOffer = true
        peer.needsOffer = false
        try {
            if (iceRestart) connection.restartIce?.()
            const offer = await connection.createOffer(iceRestart ? { iceRestart: true } : undefined)
            if (!this.#hasPeer(peer)) return
            this.#bufferLocalCandidates(peer)
            await this.#sendDescription(peer, offer, { type: 'signal_offer', ice_restart: iceRestart })
        } finally {
            peer.makingOffer = false
        }
    }

    async #continueNegotiation(peer) {
        if (!this.#hasPeer(peer)) return
        if (peer.needsOffer) await this.#makeOffer(peer)
        if (this.#hasPeer(peer) && peer.connection.signalingState === 'stable') {
            await applyVideoSenderLimits(peer.connection)
        }
        this.#scheduleRetry(peer)
    }

    async #addCandidate(peer, candidate) {
        try {
            const { RTCIceCandidate } = this.webrtcRuntime
            const normalizedCandidate = candidate == null || candidate.candidate === ''
                ? null
                : new RTCIceCandidate(candidate)
            await peer.connection.addIceCandidate(normalizedCandidate)
        } catch (error) {
            if (this.#hasPeer(peer)) this.onError?.(error)
        }
    }

    #updateIceState(peer) {
        if (!this.#hasPeer(peer)) return
        const { iceConnectionState, connectionState } = peer.connection
        const state = connectionState === 'failed' || connectionState === 'closed'
            ? connectionState
            : (!iceConnectionState || iceConnectionState === 'new')
                ? connectionState ?? 'new'
                : iceConnectionState
        if (peer.info.iceState === state) return

        peer.info.iceState = state
        this.#publishPeers()
        if (connectedStates.has(state)) {
            this.#clearRestartTimer(peer)
            peer.restartAttempts = 0
        } else if (state === 'failed' && !peer.restartAttempts) {
            this.#clearRestartTimer(peer)
            this.#restart(peer, true)
        } else if (state === 'disconnected' && !peer.restartAttempts) {
            this.#scheduleRestart(peer, this.disconnectGraceMs)
        } else if (restartStates.has(state)) {
            this.#scheduleRetry(peer)
        } else {
            this.#clearRestartTimer(peer)
        }
    }

    #scheduleRetry(peer) {
        if (!this.#hasPeer(peer) || !restartStates.has(peer.info.iceState)) return
        const { signalingState } = peer.connection
        if (signalingState !== 'stable' && signalingState !== 'have-local-offer') return
        if (!peer.restartAttempts && peer.info.iceState === 'failed') {
            this.#restart(peer, true)
            return
        }
        const delay = peer.restartAttempts
            ? this.restartDelayMs * 2 ** (peer.restartAttempts - 1)
            : this.disconnectGraceMs
        this.#scheduleRestart(peer, delay)
    }

    #scheduleRestart(peer, delay) {
        if (peer.restartTimer !== null || peer.restartAttempts >= maxRestartAttempts) return
        peer.restartTimer = this.timers.setTimeout(() => {
            peer.restartTimer = null
            this.#restart(peer, true)
        }, delay)
    }

    #clearRestartTimer(peer) {
        if (peer.restartTimer === null) return
        this.timers.clearTimeout(peer.restartTimer)
        peer.restartTimer = null
    }

    #restart(peer, onlyIfUnhealthy) {
        if (peer.restartQueued || peer.restartAttempts >= maxRestartAttempts) return
        peer.restartQueued = true
        return this.#enqueue(peer, async () => {
            try {
                if (onlyIfUnhealthy && !restartStates.has(peer.info.iceState)) return
                if (peer.connection.signalingState === 'have-local-offer') {
                    await peer.connection.setLocalDescription({ type: 'rollback' })
                    if (!this.#hasPeer(peer)) return
                }
                if (peer.connection.signalingState !== 'stable') return

                this.#clearRestartTimer(peer)
                peer.restartAttempts += 1
                await this.#makeOffer(peer, true)
            } finally {
                peer.restartQueued = false
                this.#scheduleRetry(peer)
            }
        })
    }
}
