import React from 'react'
import { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, mediaDevices, RTCView } from 'react-native-webrtc'
import { buildVideoConstraints } from './video-config.js'

export function getWebRtcRuntime() {
    return { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate }
}

export function acquireLocalStream({ audio, video }) {
    return mediaDevices.getUserMedia({ audio, video: buildVideoConstraints(video) })
}

export async function listVideoInputs() {
    if (typeof mediaDevices?.enumerateDevices !== 'function') return []
    const allDevices = await mediaDevices.enumerateDevices()
    const cameras = []
    let cameraNumber = 0
    for (const device of allDevices) {
        if (device?.kind !== 'videoinput' || !device.deviceId) continue
        cameraNumber += 1
        const trimmedLabel = typeof device.label === 'string' ? device.label.trim() : ''
        const fallbackLabel = device.facing === 'front'
            ? 'Front Camera'
            : device.facing === 'environment'
                ? 'Back Camera'
                : `Camera ${cameraNumber}`
        cameras.push({
            deviceId: device.deviceId,
            label: trimmedLabel || fallbackLabel
        })
    }
    return cameras
}

export async function selectLocalCamera(localStream, deviceId) {
    if (!deviceId) return null
    const [track] = localStream?.getVideoTracks() ?? []
    if (!track) {
        return mediaDevices.getUserMedia({ audio: false, video: buildVideoConstraints({ deviceId }) })
    }

    const constraints = track.getConstraints?.() ?? {}
    const { facingMode, ...restConstraints } = constraints
    if (typeof track.applyConstraints === 'function') {
        await track.applyConstraints(buildVideoConstraints({ ...restConstraints, deviceId }))
        return null
    }
    throw new Error('Camera selection is not supported on this device')
}

export function subscribeDeviceChanges(handler) {
    if (typeof mediaDevices?.addEventListener !== 'function') return () => {}
    mediaDevices.addEventListener('devicechange', handler)
    return () => mediaDevices.removeEventListener('devicechange', handler)
}

export function stopLocalStream(localStream) {
    if (!localStream) return
    for (const track of localStream.getTracks()) track.stop()
    localStream.release()
}

export function VideoStreamView({ stream, muted, objectFit = 'cover', mirror = false, ...props }) {
    if (!stream) return null
    return <RTCView {...props} streamURL={stream.toURL()} objectFit={objectFit} mirror={mirror} />
}
