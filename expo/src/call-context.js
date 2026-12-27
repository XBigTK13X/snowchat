import React from 'react'
import { useAppContext } from './app-context.js'
import { sanitizeRoomId } from './util.js'
import { acquireLocalStream, getWebRtcRuntime, stopLocalStream, switchLocalCamera } from './webrtc/media-adapter'
import { PeerMeshManager } from './webrtc/peer-mesh.js'

const CallContext = React.createContext(null)
const idleCall = {
    activeRoomId: null,
    localStream: null,
    remotePeers: [],
    audioEnabled: false,
    videoEnabled: false,
    callStatus: 'idle'
}
const signalTypes = new Set(['signal_offer', 'signal_answer', 'signal_ice'])

function sendRoomEvent(session, type, fields) {
    return session.client.send({ type, room_id: session.roomId, ...fields })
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

export function useCallContext() {
    const value = React.useContext(CallContext)
    if (!value) throw new Error('useCallContext must be used within CallContextProvider')
    return value
}

export function CallContextProvider({ children }) {
    const { wsClient, clientOptions } = useAppContext()
    const currentSession = React.useRef(null)
    const [call, setCall] = React.useState(idleCall)
    const [callError, setCallError] = React.useState(null)

    const publish = React.useCallback(session => {
        if (currentSession.current !== session) return

        const recovering = session.remotePeers.some(peer => ['disconnected', 'failed'].includes(peer.iceState))
        let callStatus = 'joining'
        if (session.joined) callStatus = recovering ? 'reconnecting' : 'in_call'
        else if (session.recovering) callStatus = 'reconnecting'

        setCall({
            activeRoomId: session.roomId,
            localStream: session.localStream,
            remotePeers: session.remotePeers,
            audioEnabled: session.media.audio,
            videoEnabled: session.media.video,
            callStatus
        })
    }, [])

    const leaveRoom = React.useCallback(() => {
        const session = currentSession.current
        currentSession.current = null
        if (session) disposeSession(session)
        setCall(idleCall)
        setCallError(null)
    }, [])

    React.useEffect(() => {
        if (!wsClient) return

        const unsubscribe = wsClient.subscribe(message => {
            const session = currentSession.current
            if (session?.client !== wsClient) return
            if (message.type === 'welcome') {
                sendJoin(session)
                return
            }
            if (message.room_id !== session.roomId) return

            if (message.type === 'room_joined' && session.joinSent && !session.joined) {
                const mesh = new PeerMeshManager({
                    localPeerId: wsClient.peerId,
                    roomId: session.roomId,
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
            if (currentSession.current?.client === wsClient) leaveRoom()
        }
    }, [wsClient, leaveRoom, publish])

    const joinRoom = async (roomId, options = {}) => {
        const validRoomId = sanitizeRoomId(roomId)
        if (!validRoomId || !wsClient) {
            setCallError(!validRoomId ? 'Invalid room ID' : 'Sign in before joining a call')
            return false
        }
        if (currentSession.current?.roomId === validRoomId && currentSession.current.client === wsClient) return true

        leaveRoom()
        const session = {
            client: wsClient,
            roomId: validRoomId,
            notify: options.notify ?? true,
            localStream: null,
            remotePeers: [],
            media: { audio: false, video: false },
            mediaPending: new Set()
        }
        currentSession.current = session
        publish(session)

        try {
            session.webrtcRuntime = getWebRtcRuntime()
            const audio = options.initialAudio ?? options.audio ?? clientOptions.defaultAudio
            const video = options.initialVideo ?? options.video ?? clientOptions.defaultVideo
            const stream = audio || video ? await acquireLocalStream({ audio, video }) : null
            if (currentSession.current !== session) {
                stopLocalStream(stream)
                return false
            }

            session.localStream = stream
            session.media = { audio: Boolean(trackOfKind(stream, 'audio')), video: Boolean(trackOfKind(stream, 'video')) }
            session.ready = true
            sendJoin(session)
            publish(session)
            return true
        } catch (error) {
            if (currentSession.current === session) {
                leaveRoom()
                setCallError(error.message)
            }
            return false
        }
    }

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
                session.mesh?.addLocalTrack(capturedTrack, session.localStream)
            }

            session.media = { ...session.media, [kind]: enabled }
            if (session.joined) sendRoomEvent(session, 'media_state', { media: session.media })
            publish(session)
            return true
        } catch (error) {
            if (currentSession.current === session) setCallError(error.message)
            return false
        } finally {
            session.mediaPending.delete(kind)
        }
    }

    const switchCamera = async () => {
        const session = currentSession.current
        const previousTrack = trackOfKind(session?.localStream, 'video')
        if (!previousTrack || session.mediaPending.has('video')) return false
        session.mediaPending.add('video')
        setCallError(null)
        let capture

        try {
            capture = await switchLocalCamera(session.localStream)
            if (currentSession.current !== session) {
                stopLocalStream(capture)
                return false
            }
            if (!capture) return true

            const track = trackOfKind(capture, 'video')
            if (!track) throw new Error('No replacement camera track is available')
            track.enabled = previousTrack.enabled
            if (session.mesh) {
                await session.mesh.replaceLocalTrack(previousTrack, track)
            } else {
                session.localStream.addTrack(track)
                session.localStream.removeTrack(previousTrack)
            }

            previousTrack.stop()
            return currentSession.current === session
        } catch (error) {
            stopLocalStream(capture)
            if (currentSession.current === session) setCallError(error.message)
            return false
        } finally {
            session.mediaPending.delete('video')
        }
    }

    const value = {
        ...call,
        callError,
        joinRoom,
        leaveRoom,
        toggleAudio: () => toggleTrack('audio'),
        toggleVideo: () => toggleTrack('video'),
        switchCamera
    }
    return <CallContext.Provider value={value}>{children}</CallContext.Provider>
}
