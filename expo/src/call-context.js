import React from 'react'
import { useAppContext } from './app-context.js'
import {
    acquireLocalStream,
    getWebRtcRuntime,
    listVideoInputs,
    selectLocalCamera,
    stopLocalStream,
    subscribeDeviceChanges
} from './webrtc/media-adapter'
import { PeerMeshManager } from './webrtc/peer-mesh.js'

const CallContext = React.createContext(null)
const idleCall = {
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

function sendRoomEvent(session, type, fields = {}) {
    return session.client.send({ type, ...fields })
}

function sendJoin(session) {
    if (!session.ready || session.joinSent || session.joined) return
    const notify = session.joinedBefore ? false : session.notify
    if (sendRoomEvent(session, 'room_join', { media: session.media, notify })) {
        session.joinSent = true
        session.joinedBefore = true
        session.joinMedia = session.media
    }
}

function disposeSession(session) {
    if (session.joinSent || session.joined) sendRoomEvent(session, 'room_leave')
    session.mesh?.destroy()
    stopLocalStream(session.localStream)
}

function trackOfKind(stream, kind) {
    return stream?.getTracks().find(track => track.kind === kind && track.readyState !== 'ended')
}

async function acquireBestEffortStream({ audio, video }) {
    if (!audio && !video) return { stream: null, notice: null }
    try {
        return { stream: await acquireLocalStream({ audio, video }), notice: null }
    } catch (primaryError) {
        if (audio && video) {
            try {
                const audioOnly = await acquireLocalStream({ audio: true, video: false })
                return { stream: audioOnly, notice: 'Camera unavailable. Joined with audio only.' }
            } catch {
                return { stream: null, notice: `${primaryError.message}. Joined listen-only.` }
            }
        }
        return { stream: null, notice: `${primaryError.message}. Joined listen-only.` }
    }
}

export function useCallContext() {
    const value = React.useContext(CallContext)
    if (!value) throw new Error('useCallContext must be used within CallContextProvider')
    return value
}

export function CallContextProvider({ children }) {
    const { wsClient } = useAppContext()
    const currentSession = React.useRef(null)
    const [call, setCall] = React.useState(idleCall)
    const [callError, setCallError] = React.useState(null)
    const [hasLeftCall, setHasLeftCall] = React.useState(false)
    const [localMirrored, setLocalMirrored] = React.useState(true)
    const [cameras, setCameras] = React.useState([])

    const refreshCameras = React.useCallback(async () => {
        try {
            const found = await listVideoInputs()
            setCameras(found)
        } catch {
            setCameras([])
        }
    }, [])

    React.useEffect(() => {
        refreshCameras()
        return subscribeDeviceChanges(refreshCameras)
    }, [refreshCameras])

    const publish = React.useCallback(session => {
        if (currentSession.current !== session) return

        const recovering = session.remotePeers.some(peer => ['disconnected', 'failed'].includes(peer.iceState))
        let callStatus = 'joining'
        if (session.joined) callStatus = recovering ? 'reconnecting' : 'in_call'
        else if (session.recovering) callStatus = 'reconnecting'

        const localVideoTrack = trackOfKind(session.localStream, 'video')
        const activeCameraId = localVideoTrack?.getSettings?.().deviceId
            ?? session.selectedCameraId
            ?? null

        setCall({
            inCall: true,
            localStream: session.localStream,
            localVideoTrackId: localVideoTrack?.id ?? null,
            activeCameraId,
            remotePeers: session.remotePeers,
            audioEnabled: session.media.audio,
            videoEnabled: session.media.video,
            callStatus
        })
    }, [])

    const resetSession = React.useCallback(() => {
        const session = currentSession.current
        currentSession.current = null
        if (session) disposeSession(session)
        setCall(idleCall)
        setCallError(null)
    }, [])

    const leaveRoom = React.useCallback(() => {
        setHasLeftCall(true)
        resetSession()
    }, [resetSession])

    React.useEffect(() => {
        if (!wsClient) return

        const unsubscribe = wsClient.subscribe(message => {
            const session = currentSession.current
            if (session?.client !== wsClient) return
            if (message.type === 'welcome') {
                sendJoin(session)
                return
            }

            if (message.type === 'room_joined' && session.joinSent && !session.joined) {
                const mesh = new PeerMeshManager({
                    localPeerId: wsClient.peerId,
                    localStream: session.localStream,
                    webrtcRuntime: session.webrtcRuntime,
                    sendSignal: payload => wsClient.send(payload),
                    onPeersChanged: peers => {
                        session.remotePeers = peers
                        publish(session)
                    },
                    onError: error => {
                        if (currentSession.current === session) setCallError(error.message)
                    }
                })
                session.mesh = mesh
                session.joined = true
                session.recovering = false
                if (session.media !== session.joinMedia) sendRoomEvent(session, 'media_state', { media: session.media })
                for (const peer of message.peers) mesh.addPeer(peer, true)
                publish(session)
                return
            }

            const { mesh } = session
            if (!mesh) return
            if (message.type === 'peer_joined') mesh.addPeer(message.peer)
            else if (message.type === 'peer_left') mesh.removePeer(message.peer_id)
            else if (message.type === 'peer_updated') mesh.updatePeerName(message.peer?.peer_id, message.peer?.display_name)
            else if (message.type === 'peer_media_state') mesh.updatePeerMedia(message.peer_id, message.media)
            else if (signalTypes.has(message.type)) mesh.handleSignal(message)
        })

        const unsubscribeStatus = wsClient.subscribeStatus(status => {
            const session = currentSession.current
            if (session?.client !== wsClient || status === 'connected') return

            session.recovering = true
            session.joined = false
            session.joinSent = false
            session.mesh?.destroy()
            session.mesh = null
            publish(session)
        })

        return () => {
            unsubscribe()
            unsubscribeStatus()
            if (currentSession.current?.client === wsClient) resetSession()
        }
    }, [wsClient, resetSession, publish])

    const joinRoom = React.useCallback(async (options = {}) => {
        if (!wsClient) {
            setCallError('Connecting to server...')
            return false
        }
        if (currentSession.current?.client === wsClient) return true

        setHasLeftCall(false)
        resetSession()
        const session = {
            client: wsClient,
            notify: options.notify ?? true,
            localStream: null,
            selectedCameraId: null,
            remotePeers: [],
            media: { audio: false, video: false },
            mediaPending: new Set()
        }
        currentSession.current = session
        publish(session)

        try {
            session.webrtcRuntime = getWebRtcRuntime()
            const audio = options.initialAudio ?? options.audio ?? true
            const video = options.initialVideo ?? options.video ?? true
            const { stream, notice } = await acquireBestEffortStream({ audio, video })
            if (currentSession.current !== session) {
                stopLocalStream(stream)
                return false
            }

            session.localStream = stream
            session.selectedCameraId = trackOfKind(stream, 'video')?.getSettings?.().deviceId ?? null
            session.media = { audio: Boolean(trackOfKind(stream, 'audio')), video: Boolean(trackOfKind(stream, 'video')) }
            session.ready = true
            if (notice) setCallError(notice)
            sendJoin(session)
            publish(session)
            refreshCameras()
            return true
        } catch (error) {
            if (currentSession.current === session) {
                resetSession()
                setCallError(error?.message || error?.name || 'Unable to join call')
            }
            return false
        }
    }, [wsClient, resetSession, publish, refreshCameras])

    const toggleTrack = async kind => {
        const session = currentSession.current
        if (!session?.ready || session.mediaPending.has(kind)) return false
        const enabled = !session.media[kind]
        session.mediaPending.add(kind)
        setCallError(null)

        try {
            const track = trackOfKind(session.localStream, kind)
            if (track) {
                if (session.mesh) session.mesh.setLocalTrackEnabled(kind, enabled)
                else track.enabled = enabled
            } else if (enabled) {
                const capture = await acquireLocalStream({ audio: kind === 'audio', video: kind === 'video' })
                const capturedTrack = trackOfKind(capture, kind)
                if (currentSession.current !== session || !capturedTrack) {
                    stopLocalStream(capture)
                    if (currentSession.current !== session) return false
                    throw new Error(`No ${kind} track is available`)
                }

                if (session.localStream) {
                    session.localStream.addTrack(capturedTrack)
                    capture.release?.(false)
                } else {
                    session.localStream = capture
                }
                if (kind === 'video') {
                    session.selectedCameraId = capturedTrack.getSettings?.().deviceId ?? session.selectedCameraId
                    refreshCameras()
                }
                session.mesh?.addLocalTrack(capturedTrack, session.localStream)
            }

            session.media = { ...session.media, [kind]: enabled }
            if (session.joined) sendRoomEvent(session, 'media_state', { media: session.media })
            publish(session)
            return true
        } catch (error) {
            if (currentSession.current === session) {
                setCallError(error?.message || error?.name || `Unable to toggle ${kind}`)
            }
            return false
        } finally {
            session.mediaPending.delete(kind)
        }
    }

    const flipCamera = React.useCallback(() => {
        setLocalMirrored(mirrored => !mirrored)
    }, [])

    const selectCamera = async deviceId => {
        const session = currentSession.current
        if (!session?.ready || !deviceId || session.mediaPending.has('video')) return false
        const previousTrack = trackOfKind(session.localStream, 'video')
        if (previousTrack && previousTrack.getSettings?.().deviceId === deviceId) return true

        session.mediaPending.add('video')
        setCallError(null)
        let capture

        try {
            capture = await selectLocalCamera(session.localStream, deviceId)
            if (currentSession.current !== session) {
                stopLocalStream(capture)
                return false
            }

            session.selectedCameraId = deviceId
            if (!capture) {
                publish(session)
                return true
            }

            const track = trackOfKind(capture, 'video')
            if (!track) throw new Error('No replacement camera track is available')

            if (previousTrack) {
                track.enabled = previousTrack.enabled
                if (session.mesh) {
                    await session.mesh.replaceLocalTrack(previousTrack, track)
                } else {
                    session.localStream.addTrack(track)
                    session.localStream.removeTrack(previousTrack)
                }
                previousTrack.stop()
            } else {
                if (session.localStream) {
                    session.localStream.addTrack(track)
                    capture.release?.(false)
                } else {
                    session.localStream = capture
                }
                session.mesh?.addLocalTrack(track, session.localStream)
                session.media = { ...session.media, video: true }
                if (session.joined) sendRoomEvent(session, 'media_state', { media: session.media })
            }

            publish(session)
            return currentSession.current === session
        } catch (error) {
            stopLocalStream(capture)
            if (currentSession.current === session) {
                setCallError(error?.message || error?.name || 'Unable to select camera')
            }
            return false
        } finally {
            session.mediaPending.delete('video')
        }
    }

    const value = {
        ...call,
        callError,
        hasLeftCall,
        localMirrored,
        cameras,
        joinRoom,
        leaveRoom,
        toggleAudio: () => toggleTrack('audio'),
        toggleVideo: () => toggleTrack('video'),
        flipCamera,
        selectCamera
    }
    return <CallContext.Provider value={value}>{children}</CallContext.Provider>
}
