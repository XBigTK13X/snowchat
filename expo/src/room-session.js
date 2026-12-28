import { PeerMeshManager } from './webrtc/peer-mesh.js'
import {
    acquireBestEffortStream,
    applyInitialMediaOverrides,
    switchSessionCamera,
    trackOfKind,
    updateSessionTrackEnabled
} from './room-media.js'

export const idleCall = {
    inCall: false,
    localStream: null,
    localVideoTrackId: null,
    activeCameraId: null,
    remotePeers: [],
    audioEnabled: false,
    videoEnabled: false,
    callStatus: 'idle'
}

const signalTypes = new Set(['signal_offer', 'signal_answer', 'signal_ice'])
const defaultJoinAckTimeoutMs = 3000
const defaultJoinRetryDelayMs = 3000
const defaultBackgroundGraceMs = 300

export function isForegroundState(appState) {
    return appState === 'active'
}

function sendRoomEvent(session, type, fields = {}) {
    return session.client.send({ type, ...fields })
}

export class RoomSessionController {
    #client = null
    #appState = 'active'
    #session = null
    #pendingMediaOptions = null
    #unsubscribeMessages = null
    #unsubscribeStatus = null
    #retryTimer = null
    #joinAckTimer = null
    #backgroundLeaveTimer = null
    #destroyed = false

    constructor({
        mediaAdapter,
        onStateChange,
        onErrorChange,
        onCamerasRefresh,
        initialAppState = 'active',
        timers = globalThis,
        joinAckTimeoutMs = defaultJoinAckTimeoutMs,
        joinRetryDelayMs = defaultJoinRetryDelayMs,
        backgroundGraceMs = defaultBackgroundGraceMs
    }) {
        this.mediaAdapter = mediaAdapter
        this.onStateChange = onStateChange
        this.onErrorChange = onErrorChange
        this.onCamerasRefresh = onCamerasRefresh
        this.#appState = initialAppState ?? 'active'
        this.timers = timers
        this.joinAckTimeoutMs = joinAckTimeoutMs
        this.joinRetryDelayMs = joinRetryDelayMs
        this.backgroundGraceMs = backgroundGraceMs
    }

    setClient(wsClient) {
        if (this.#destroyed || this.#client === wsClient) return
        this.#detachClient()
        this.#clearAllTimers()
        this.#resetSession()
        this.#client = wsClient ?? null

        if (!this.#client) return

        const activeClient = this.#client
        this.#unsubscribeMessages = activeClient.subscribe(message => {
            this.#handleMessage(activeClient, message)
        })
        this.#unsubscribeStatus = activeClient.subscribeStatus(status => {
            this.#handleStatus(activeClient, status)
        })

        if (isForegroundState(this.#appState)) {
            this.#ensureRoomMembership()
        }
    }

    setAppState(nextAppState) {
        if (this.#destroyed) return
        const normalizedState = nextAppState ?? 'active'
        this.#appState = normalizedState

        if (isForegroundState(normalizedState)) {
            this.#clearBackgroundLeaveTimer()
            this.#ensureRoomMembership()
            return
        }

        this.#clearRetryTimer()
        this.#clearJoinAckTimer()

        if (normalizedState === 'background' && this.#session) {
            if (this.#isAcquiringMedia(this.#session)) return
            this.#resetSession()
        }
    }

    applyDeepLink(link) {
        if (this.#destroyed || !link) return
        const { initialAudio, initialVideo } = link

        if (this.#session) {
            if (this.#session.ready) {
                if (typeof initialAudio === 'boolean' && initialAudio !== this.#session.media.audio) {
                    this.#setTrackEnabled('audio', initialAudio)
                }
                if (typeof initialVideo === 'boolean' && initialVideo !== this.#session.media.video) {
                    this.#setTrackEnabled('video', initialVideo)
                }
            } else {
                this.#session.pendingMediaOverrides = { initialAudio, initialVideo }
            }
            return
        }

        if (typeof initialAudio === 'boolean' || typeof initialVideo === 'boolean') {
            this.#pendingMediaOptions = { initialAudio, initialVideo }
        }

        if (isForegroundState(this.#appState)) {
            this.#ensureRoomMembership()
        }
    }

    toggleAudio() {
        const session = this.#session
        if (!session?.ready) return Promise.resolve(false)
        return this.#setTrackEnabled('audio', !session.media.audio)
    }

    toggleVideo() {
        const session = this.#session
        if (!session?.ready) return Promise.resolve(false)
        return this.#setTrackEnabled('video', !session.media.video)
    }

    async selectCamera(deviceId) {
        const session = this.#session
        if (!session?.ready || !deviceId || session.mediaPending.has('video')) return false

        session.mediaPending.add('video')
        this.onErrorChange?.(null)
        try {
            const switched = await switchSessionCamera({
                session,
                isCurrent: () => this.#session === session,
                mediaAdapter: this.mediaAdapter,
                deviceId,
                onMediaChanged: () => {
                    if (session.joined) sendRoomEvent(session, 'media_state', { media: session.media })
                }
            })
            if (switched) this.#publish(session)
            return switched
        } catch (error) {
            if (this.#session === session) {
                this.onErrorChange?.(error?.message || error?.name || 'Unable to select camera')
            }
            return false
        } finally {
            session.mediaPending.delete('video')
            this.#checkBackgroundLeave(session)
        }
    }

    destroy() {
        if (this.#destroyed) return
        this.#destroyed = true
        this.#detachClient()
        this.#clearAllTimers()
        this.#resetSession()
        this.#client = null
    }

    #detachClient() {
        this.#unsubscribeMessages?.()
        this.#unsubscribeMessages = null
        this.#unsubscribeStatus?.()
        this.#unsubscribeStatus = null
    }

    #isAcquiringMedia(session) {
        return Boolean(session && (!session.ready || session.mediaPending.size > 0))
    }

    #clearRetryTimer() {
        if (this.#retryTimer === null) return
        this.timers.clearTimeout(this.#retryTimer)
        this.#retryTimer = null
    }

    #clearJoinAckTimer() {
        if (this.#joinAckTimer === null) return
        this.timers.clearTimeout(this.#joinAckTimer)
        this.#joinAckTimer = null
    }

    #clearBackgroundLeaveTimer() {
        if (this.#backgroundLeaveTimer === null) return
        this.timers.clearTimeout(this.#backgroundLeaveTimer)
        this.#backgroundLeaveTimer = null
    }

    #clearAllTimers() {
        this.#clearRetryTimer()
        this.#clearJoinAckTimer()
        this.#clearBackgroundLeaveTimer()
    }

    #publish(session) {
        if (this.#session !== session) return

        const recovering = session.remotePeers.some(peer => ['disconnected', 'failed'].includes(peer.iceState))
        let callStatus = 'joining'
        if (session.joined) callStatus = recovering ? 'reconnecting' : 'in_call'
        else if (session.recovering) callStatus = 'reconnecting'

        const localVideoTrack = trackOfKind(session.localStream, 'video')
        const activeCameraId = localVideoTrack?.getSettings?.().deviceId
            ?? session.selectedCameraId
            ?? null

        this.onStateChange?.({
            inCall: true,
            localStream: session.localStream,
            localVideoTrackId: localVideoTrack?.id ?? null,
            activeCameraId,
            remotePeers: session.remotePeers,
            audioEnabled: session.media.audio,
            videoEnabled: session.media.video,
            callStatus
        })
    }

    #resetSession(preserveError = false) {
        const session = this.#session
        this.#session = null
        this.#clearJoinAckTimer()
        this.#clearBackgroundLeaveTimer()
        if (session) {
            if (session.joinSent || session.joined) sendRoomEvent(session, 'room_leave')
            session.mesh?.destroy()
            this.mediaAdapter.stopLocalStream(session.localStream)
        }
        this.onStateChange?.(idleCall)
        if (!preserveError) this.onErrorChange?.(null)
    }

    #ensureRoomMembership() {
        if (this.#destroyed || !isForegroundState(this.#appState) || !this.#client) return

        const session = this.#session
        if (!session) {
            this.#clearRetryTimer()
            this.#startSession()
            return
        }

        if (session.ready && !session.joined) {
            this.#ensureJoinInFlight(session)
        }
    }

    #scheduleSessionRetry() {
        if (this.#destroyed || !isForegroundState(this.#appState) || !this.#client) return
        if (this.#retryTimer !== null) return
        this.#retryTimer = this.timers.setTimeout(() => {
            this.#retryTimer = null
            this.#ensureRoomMembership()
        }, this.joinRetryDelayMs)
    }

    #scheduleBackgroundLeave(session) {
        if (this.#backgroundLeaveTimer !== null) return
        this.#backgroundLeaveTimer = this.timers.setTimeout(() => {
            this.#backgroundLeaveTimer = null
            if (this.#session === session && this.#appState === 'background' && !this.#isAcquiringMedia(session)) {
                this.#resetSession()
            }
        }, this.backgroundGraceMs)
    }

    #checkBackgroundLeave(session) {
        if (this.#session !== session) return
        if (this.#appState !== 'background') return
        if (this.#isAcquiringMedia(session)) return
        this.#scheduleBackgroundLeave(session)
    }

    async #startSession() {
        const activeClient = this.#client
        if (!activeClient || this.#session || !isForegroundState(this.#appState)) return

        const options = this.#pendingMediaOptions ?? {}
        this.#pendingMediaOptions = null

        const session = {
            client: activeClient,
            notify: true,
            localStream: null,
            selectedCameraId: null,
            remotePeers: [],
            media: { audio: false, video: false },
            mediaPending: new Set(),
            ready: false,
            joined: false,
            joinedBefore: false,
            joinSent: false,
            joinAckAttempts: 0,
            recovering: false,
            pendingMediaOverrides: null
        }
        this.#session = session
        this.#publish(session)

        try {
            session.webrtcRuntime = this.mediaAdapter.getWebRtcRuntime()
            const audio = options.initialAudio ?? true
            const video = options.initialVideo ?? true
            const { stream, notice } = await acquireBestEffortStream(this.mediaAdapter, { audio, video })
            if (this.#session !== session) {
                this.mediaAdapter.stopLocalStream(stream)
                return
            }

            session.localStream = stream
            session.selectedCameraId = trackOfKind(stream, 'video')?.getSettings?.().deviceId ?? null
            session.media = {
                audio: Boolean(trackOfKind(stream, 'audio')),
                video: Boolean(trackOfKind(stream, 'video'))
            }

            if (session.pendingMediaOverrides) {
                const overrides = session.pendingMediaOverrides
                session.pendingMediaOverrides = null
                applyInitialMediaOverrides(session, overrides)
            }

            session.ready = true
            if (notice) this.onErrorChange?.(notice)
            this.#publish(session)
            this.onCamerasRefresh?.()

            if (this.#appState === 'background') {
                this.#scheduleBackgroundLeave(session)
                return
            }

            if (isForegroundState(this.#appState)) {
                this.#ensureJoinInFlight(session)
            }
        } catch (error) {
            if (this.#session === session) {
                this.#resetSession(true)
                this.onErrorChange?.(error?.message || error?.name || 'Unable to join call')
                this.#scheduleSessionRetry()
            }
        }
    }

    #ensureJoinInFlight(session) {
        if (this.#session !== session || !session.ready || session.joined) return
        if (!isForegroundState(this.#appState)) return
        if (session.client.getStatus() !== 'connected') return

        if (!session.client.isWelcomed()) {
            this.#scheduleJoinAckTimeout(session)
            return
        }

        if (!session.joinSent) {
            const notify = session.joinedBefore ? false : session.notify
            if (sendRoomEvent(session, 'room_join', { media: session.media, notify })) {
                session.joinSent = true
                session.joinMedia = session.media
                this.#scheduleJoinAckTimeout(session)
            }
            return
        }

        this.#scheduleJoinAckTimeout(session)
    }

    #scheduleJoinAckTimeout(session) {
        if (this.#joinAckTimer !== null) return
        this.#joinAckTimer = this.timers.setTimeout(() => {
            this.#joinAckTimer = null
            if (this.#session !== session || session.joined || !isForegroundState(this.#appState)) return
            if (session.client.getStatus() !== 'connected') return

            if (!session.client.isWelcomed()) {
                session.client.reconnect?.()
                return
            }

            session.joinAckAttempts += 1
            session.joinSent = false
            if (session.joinAckAttempts >= 2) {
                session.joinAckAttempts = 0
                session.client.reconnect?.()
                return
            }

            this.#ensureJoinInFlight(session)
        }, this.joinAckTimeoutMs)
    }

    #handleMessage(activeClient, message) {
        const session = this.#session
        if (session?.client !== activeClient) return

        if (message.type === 'welcome') {
            if (session.ready && !session.joined) {
                this.#clearJoinAckTimer()
                this.#clearRetryTimer()
                session.joinSent = false
                session.joinAckAttempts = 0
                this.#ensureJoinInFlight(session)
            }
            return
        }

        if (message.type === 'error' && session.ready && !session.joined) {
            this.#clearJoinAckTimer()
            session.joinSent = false
            if (this.#retryTimer === null && isForegroundState(this.#appState)) {
                this.#retryTimer = this.timers.setTimeout(() => {
                    this.#retryTimer = null
                    if (this.#session !== session || session.joined || !isForegroundState(this.#appState)) return
                    if (activeClient.getStatus() === 'connected' && !activeClient.isWelcomed()) {
                        activeClient.reconnect?.()
                    } else {
                        this.#ensureJoinInFlight(session)
                    }
                }, this.joinRetryDelayMs)
            }
            return
        }

        if (message.type === 'room_joined' && session.joinSent && !session.joined) {
            this.#clearJoinAckTimer()
            this.#clearRetryTimer()
            const mesh = new PeerMeshManager({
                localPeerId: activeClient.peerId,
                localStream: session.localStream,
                webrtcRuntime: session.webrtcRuntime,
                sendSignal: payload => activeClient.send(payload),
                onPeersChanged: peers => {
                    session.remotePeers = peers
                    this.#publish(session)
                },
                onError: error => {
                    if (this.#session === session) this.onErrorChange?.(error.message)
                },
                timers: this.timers
            })
            session.mesh = mesh
            session.joined = true
            session.joinedBefore = true
            session.joinSent = false
            session.joinAckAttempts = 0
            session.recovering = false
            if (session.media !== session.joinMedia) {
                sendRoomEvent(session, 'media_state', { media: session.media })
            }
            for (const peer of message.peers) mesh.addPeer(peer, true)
            this.#publish(session)
            return
        }

        const { mesh } = session
        if (!mesh) return
        if (message.type === 'peer_joined') mesh.addPeer(message.peer)
        else if (message.type === 'peer_left') mesh.removePeer(message.peer_id)
        else if (message.type === 'peer_updated') mesh.updatePeerName(message.peer?.peer_id, message.peer?.display_name)
        else if (message.type === 'peer_media_state') mesh.updatePeerMedia(message.peer_id, message.media)
        else if (signalTypes.has(message.type)) mesh.handleSignal(message)
    }

    #handleStatus(activeClient, status) {
        const session = this.#session
        if (session?.client !== activeClient) return

        if (status === 'connected') {
            if (session.ready && !session.joined) {
                this.#ensureJoinInFlight(session)
            }
            return
        }

        this.#clearJoinAckTimer()
        this.#clearRetryTimer()
        session.recovering = true
        session.joined = false
        session.joinSent = false
        session.joinAckAttempts = 0
        session.mesh?.destroy()
        session.mesh = null
        session.remotePeers = []
        this.#publish(session)
    }

    async #setTrackEnabled(kind, enabled) {
        const session = this.#session
        if (!session?.ready || session.mediaPending.has(kind)) return false
        if (session.media[kind] === enabled) return true
        session.mediaPending.add(kind)
        this.onErrorChange?.(null)

        try {
            const updated = await updateSessionTrackEnabled({
                session,
                isCurrent: () => this.#session === session,
                mediaAdapter: this.mediaAdapter,
                kind,
                enabled,
                onCamerasRefresh: this.onCamerasRefresh
            })
            if (!updated) return false
            if (session.joined) sendRoomEvent(session, 'media_state', { media: session.media })
            this.#publish(session)
            return true
        } catch (error) {
            if (this.#session === session) {
                this.onErrorChange?.(error?.message || error?.name || `Unable to toggle ${kind}`)
            }
            return false
        } finally {
            session.mediaPending.delete(kind)
            this.#checkBackgroundLeave(session)
        }
    }
}
