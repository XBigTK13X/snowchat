import { buildVideoConstraints } from './video-config.js'

function isCameraLockError(error) {
    return error?.name === 'NotReadableError' || error?.name === 'AbortError'
}

export async function listWebCameras(mediaDevices = globalThis.navigator?.mediaDevices) {
    if (typeof mediaDevices?.enumerateDevices !== 'function') return []
    const allDevices = await mediaDevices.enumerateDevices()
    const cameras = []
    let cameraNumber = 0
    for (const device of allDevices) {
        if (device?.kind !== 'videoinput' || !device.deviceId) continue
        cameraNumber += 1
        const trimmedLabel = typeof device.label === 'string' ? device.label.trim() : ''
        cameras.push({
            deviceId: device.deviceId,
            label: trimmedLabel || `Camera ${cameraNumber}`
        })
    }
    return cameras
}

export async function selectWebCamera(localStream, targetDeviceId, mediaDevices = globalThis.navigator?.mediaDevices) {
    if (!targetDeviceId) return null
    if (!mediaDevices?.getUserMedia) {
        throw new Error('Media capture requires HTTPS or localhost')
    }

    const [previousTrack] = localStream?.getVideoTracks?.() ?? []
    const previousSettings = previousTrack?.getSettings?.() ?? {}
    if (previousTrack && previousSettings.deviceId === targetDeviceId) {
        return null
    }

    const targetConstraint = buildVideoConstraints({ deviceId: { exact: targetDeviceId } })
    try {
        return await mediaDevices.getUserMedia({ audio: false, video: targetConstraint })
    } catch (error) {
        if (!previousTrack || !isCameraLockError(error)) {
            throw error
        }
        previousTrack.stop()
        try {
            return await mediaDevices.getUserMedia({ audio: false, video: targetConstraint })
        } catch (retryError) {
            const restoreConstraint = previousSettings.deviceId
                ? buildVideoConstraints({ deviceId: { exact: previousSettings.deviceId } })
                : previousSettings.facingMode
                    ? buildVideoConstraints({ facingMode: previousSettings.facingMode })
                    : buildVideoConstraints(true)
            await mediaDevices.getUserMedia({ audio: false, video: restoreConstraint }).catch(() => null)
            throw retryError
        }
    }
}
