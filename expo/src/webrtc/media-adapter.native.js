import React from 'react'
import { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, mediaDevices, RTCView } from 'react-native-webrtc'

export function getWebRtcRuntime() {
    return { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate }
}

export function acquireLocalStream({ audio, video }) {
    return mediaDevices.getUserMedia({ audio, video })
}

export async function switchLocalCamera(localStream) {
    const [track] = localStream?.getVideoTracks() ?? []
    if (!track) return null

    const { deviceId, facingMode, ...constraints } = track.getConstraints()
    const currentFacingMode = track.getSettings().facingMode ?? facingMode
    await track.applyConstraints({
        ...constraints,
        facingMode: currentFacingMode === 'environment' ? 'user' : 'environment'
    })
    return null
}

export function stopLocalStream(localStream) {
    if (!localStream) return
    for (const track of localStream.getTracks()) track.stop()
    localStream.release()
}

export function VideoStreamView({ stream, muted, objectFit = 'cover', ...props }) {
    if (!stream) return null
    return <RTCView {...props} streamURL={stream.toURL()} objectFit={objectFit} />
}
