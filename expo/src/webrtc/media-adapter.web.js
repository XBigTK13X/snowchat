import React from 'react'

export function getWebRtcRuntime() {
    const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } = globalThis
    if (!RTCPeerConnection) throw new Error('WebRTC is unavailable in this browser')
    return { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate }
}

export function acquireLocalStream({ audio, video }) {
    return getUserMedia({ audio, video })
}

function getUserMedia(constraints) {
    const mediaDevices = globalThis.navigator?.mediaDevices
    if (!mediaDevices?.getUserMedia) throw new Error('Media capture requires HTTPS or localhost')
    return mediaDevices.getUserMedia(constraints)
}

export async function switchLocalCamera(localStream) {
    const [track] = localStream?.getVideoTracks() ?? []
    if (!track) return null

    const { facingMode, deviceId } = track.getSettings()
    const devices = facingMode ? [] : await globalThis.navigator.mediaDevices.enumerateDevices()
    const alternateCamera = devices.find(device => device.kind === 'videoinput' && device.deviceId !== deviceId)
    const video = alternateCamera
        ? { deviceId: { exact: alternateCamera.deviceId } }
        : { facingMode: { exact: facingMode === 'environment' ? 'user' : 'environment' } }
    return getUserMedia({ audio: false, video })
}

export function stopLocalStream(localStream) {
    for (const track of localStream?.getTracks() ?? []) track.stop()
}

export function VideoStreamView({ stream, muted = false, style, objectFit = 'cover', mirror, ...props }) {
    const ref = React.useRef(null)

    React.useEffect(() => {
        const element = ref.current
        element.srcObject = stream ?? null
        return () => {
            element.srcObject = null
        }
    }, [stream])

    return <video {...props} ref={ref} autoPlay playsInline muted={muted} style={{ objectFit, transform: mirror ? 'scaleX(-1)' : undefined, ...style }} />
}
