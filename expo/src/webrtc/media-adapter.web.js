import React from 'react'
import { listWebCameras, selectWebCamera } from './camera-switch.js'
import { buildVideoConstraints } from './video-config.js'

export function getWebRtcRuntime() {
    const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } = globalThis
    if (!RTCPeerConnection) throw new Error('WebRTC is unavailable in this browser')
    return { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate }
}

export function acquireLocalStream({ audio, video }) {
    const mediaDevices = globalThis.navigator?.mediaDevices
    if (!mediaDevices?.getUserMedia) throw new Error('Media capture requires HTTPS or localhost')
    return mediaDevices.getUserMedia({ audio, video: buildVideoConstraints(video) })
}

export function listVideoInputs() {
    return listWebCameras()
}

export function selectLocalCamera(localStream, deviceId) {
    return selectWebCamera(localStream, deviceId)
}

export function subscribeDeviceChanges(handler) {
    const mediaDevices = globalThis.navigator?.mediaDevices
    if (typeof mediaDevices?.addEventListener !== 'function') return () => {}
    mediaDevices.addEventListener('devicechange', handler)
    return () => mediaDevices.removeEventListener('devicechange', handler)
}

export function stopLocalStream(localStream) {
    for (const track of localStream?.getTracks() ?? []) track.stop()
}

export function VideoStreamView({ stream, trackId, muted = false, style, objectFit = 'cover', mirror, ...props }) {
    const ref = React.useRef(null)

    React.useEffect(() => {
        const element = ref.current
        if (!element) return
        element.srcObject = null
        element.srcObject = stream ?? null
        if (stream && typeof element.play === 'function') {
            element.play().catch(() => {})
        }
        return () => {
            element.srcObject = null
        }
    }, [stream, trackId])

    return <video {...props} ref={ref} autoPlay playsInline muted={muted} style={{ display: 'block', objectFit, pointerEvents: 'none', transform: mirror ? 'scaleX(-1)' : undefined, ...style }} />
}
