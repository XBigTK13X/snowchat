import assert from 'node:assert/strict'
import test from 'node:test'
import {
    applyVideoSenderLimits,
    buildVideoConstraints,
    videoCaptureConstraints,
    videoEncodingLimits
} from '../webrtc/video-config.js'

test('builds constrained video capture options while preserving device selection', () => {
    assert.equal(buildVideoConstraints(false), false)
    assert.equal(buildVideoConstraints(null), false)
    assert.deepEqual(buildVideoConstraints(true), videoCaptureConstraints)
    assert.deepEqual(
        buildVideoConstraints({ deviceId: { exact: 'cam-2' } }),
        { deviceId: { exact: 'cam-2' }, ...videoCaptureConstraints }
    )
    assert.deepEqual(
        buildVideoConstraints({ deviceId: 'cam-3', width: 1920, height: 1080, frameRate: 60 }),
        { deviceId: 'cam-3', ...videoCaptureConstraints }
    )
})

test('applies video sender bitrate, framerate, and degradation limits safely', async () => {
    const applied = []
    let videoParameters = {
        encodings: [{ active: true }],
        degradationPreference: null
    }
    const audioSender = {
        track: { kind: 'audio' },
        getParameters: () => ({ encodings: [{ active: true }] }),
        setParameters: async () => {
            throw new Error('Audio sender should not be modified')
        }
    }
    const emptySender = {
        track: { kind: 'video' },
        getParameters: () => ({ encodings: [] }),
        setParameters: async () => {
            throw new Error('Sender with no encodings should not be modified')
        }
    }
    const videoSender = {
        track: { kind: 'video' },
        getParameters: () => ({
            degradationPreference: videoParameters.degradationPreference,
            encodings: videoParameters.encodings.map(encoding => ({ ...encoding }))
        }),
        setParameters: async nextParameters => {
            applied.push(nextParameters)
            videoParameters = nextParameters
        }
    }
    const connection = { getSenders: () => [audioSender, emptySender, videoSender] }

    await applyVideoSenderLimits(connection)
    assert.equal(applied.length, 1)
    assert.equal(applied[0].degradationPreference, videoEncodingLimits.degradationPreference)
    assert.equal(applied[0].encodings[0].maxBitrate, videoEncodingLimits.maxBitrate)
    assert.equal(applied[0].encodings[0].maxFramerate, videoEncodingLimits.maxFramerate)

    await applyVideoSenderLimits(connection)
    assert.equal(applied.length, 1)
})

test('falls back to bitrate and framerate caps when degradationPreference is rejected', async () => {
    const attempts = []
    let current = { encodings: [{ active: true }] }
    const videoSender = {
        track: { kind: 'video' },
        getParameters: () => ({
            ...current,
            encodings: current.encodings.map(encoding => ({ ...encoding }))
        }),
        setParameters: async nextParameters => {
            attempts.push(nextParameters)
            if (nextParameters.degradationPreference) {
                throw new Error('Unsupported degradationPreference')
            }
            current = nextParameters
        }
    }

    await applyVideoSenderLimits({ getSenders: () => [videoSender] })
    assert.equal(attempts.length, 2)
    assert.equal(current.encodings[0].maxBitrate, videoEncodingLimits.maxBitrate)
    assert.equal(current.encodings[0].maxFramerate, videoEncodingLimits.maxFramerate)
})
