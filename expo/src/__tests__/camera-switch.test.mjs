import test from 'node:test'
import assert from 'node:assert/strict'
import { listWebCameras, selectWebCamera } from '../webrtc/camera-switch.js'
import { videoCaptureConstraints } from '../webrtc/video-config.js'

function mockStream(deviceId, facingMode) {
    let stopped = false
    const track = {
        id: `track-${deviceId}`,
        kind: 'video',
        getSettings: () => ({ deviceId, facingMode }),
        stop: () => {
            stopped = true
        },
        get stopped() {
            return stopped
        }
    }
    return {
        track,
        getVideoTracks: () => [track],
        getTracks: () => [track]
    }
}

test('lists videoinput cameras with fallback labels and ignores non-video devices', async () => {
    const mediaDevices = {
        async enumerateDevices() {
            return [
                { kind: 'audioinput', deviceId: 'mic-1', label: 'Mic' },
                { kind: 'videoinput', deviceId: 'cam-1', label: 'Logitech C920' },
                { kind: 'videoinput', deviceId: '', label: 'Empty ID' },
                { kind: 'videoinput', deviceId: 'cam-2', label: '' }
            ]
        }
    }

    const cameras = await listWebCameras(mediaDevices)
    assert.deepEqual(cameras, [
        { deviceId: 'cam-1', label: 'Logitech C920' },
        { deviceId: 'cam-2', label: 'Camera 2' }
    ])
})

test('selects a specific camera by deviceId and skips no-op selection of active camera', async () => {
    const requested = []
    const mediaDevices = {
        async getUserMedia(constraints) {
            requested.push(constraints)
            return mockStream(constraints.video.deviceId.exact, 'user')
        }
    }

    const initial = mockStream('cam-1', 'user')
    const same = await selectWebCamera(initial, 'cam-1', mediaDevices)
    assert.equal(same, null)
    assert.equal(requested.length, 0)

    const switched = await selectWebCamera(initial, 'cam-2', mediaDevices)
    assert.equal(switched.getVideoTracks()[0].getSettings().deviceId, 'cam-2')
    assert.deepEqual(requested, [{
        audio: false,
        video: { deviceId: { exact: 'cam-2' }, ...videoCaptureConstraints }
    }])
})

test('stops current track and retries when camera hardware is locked', async () => {
    const initial = mockStream('front', 'user')
    const mediaDevices = {
        async getUserMedia(constraints) {
            if (!initial.track.stopped) {
                const error = new Error('Device in use')
                error.name = 'NotReadableError'
                throw error
            }
            return mockStream(constraints.video.deviceId.exact, 'environment')
        }
    }

    const switched = await selectWebCamera(initial, 'back', mediaDevices)
    assert.equal(initial.track.stopped, true)
    assert.equal(switched.getVideoTracks()[0].getSettings().deviceId, 'back')
})
