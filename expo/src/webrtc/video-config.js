export const videoCaptureConstraints = {
    width: { ideal: 480 },
    height: { ideal: 360 },
    frameRate: { ideal: 20 }
}

export const videoEncodingLimits = {
    maxBitrate: 350000,
    maxFramerate: 20,
    degradationPreference: 'maintain-framerate'
}

export function buildVideoConstraints(video) {
    if (!video) return false
    if (video === true) return { ...videoCaptureConstraints }
    return { ...video, ...videoCaptureConstraints }
}

function hasExpectedEncodingLimits(parameters, includeDegradation) {
    if (includeDegradation && parameters.degradationPreference !== videoEncodingLimits.degradationPreference) {
        return false
    }
    return parameters.encodings.every(encoding => (
        encoding.maxBitrate === videoEncodingLimits.maxBitrate
        && encoding.maxFramerate === videoEncodingLimits.maxFramerate
    ))
}

function writeEncodingLimits(parameters, includeDegradation) {
    for (const encoding of parameters.encodings) {
        encoding.maxBitrate = videoEncodingLimits.maxBitrate
        encoding.maxFramerate = videoEncodingLimits.maxFramerate
    }
    if (includeDegradation) {
        parameters.degradationPreference = videoEncodingLimits.degradationPreference
    }
}

export async function applyVideoSenderLimits(connection) {
    const senders = connection?.getSenders?.() ?? []
    for (const sender of senders) {
        if (sender?.track?.kind !== 'video') continue
        if (typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') continue

        const parameters = sender.getParameters()
        if (!Array.isArray(parameters?.encodings) || parameters.encodings.length === 0) continue
        if (hasExpectedEncodingLimits(parameters, true)) continue

        writeEncodingLimits(parameters, true)
        try {
            await sender.setParameters(parameters)
        } catch {
            const fallbackParameters = sender.getParameters()
            if (!Array.isArray(fallbackParameters?.encodings) || fallbackParameters.encodings.length === 0) continue
            if (hasExpectedEncodingLimits(fallbackParameters, false)) continue
            writeEncodingLimits(fallbackParameters, false)
            try {
                await sender.setParameters(fallbackParameters)
            } catch {
                continue
            }
        }
    }
}
