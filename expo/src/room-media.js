export function trackOfKind(stream, kind) {
    return stream?.getTracks().find(track => track.kind === kind && track.readyState !== 'ended')
}

export async function acquireBestEffortStream(mediaAdapter, { audio, video }) {
    if (!audio && !video) return { stream: null, notice: null }
    try {
        return { stream: await mediaAdapter.acquireLocalStream({ audio, video }), notice: null }
    } catch (primaryError) {
        if (audio && video) {
            try {
                const audioOnly = await mediaAdapter.acquireLocalStream({ audio: true, video: false })
                return { stream: audioOnly, notice: 'Camera unavailable. Joined with audio only.' }
            } catch {
                return { stream: null, notice: `${primaryError.message}. Joined listen-only.` }
            }
        }
        return { stream: null, notice: `${primaryError.message}. Joined listen-only.` }
    }
}

export function applyInitialMediaOverrides(session, overrides) {
    if (overrides.initialAudio === false) {
        const audioTrack = trackOfKind(session.localStream, 'audio')
        if (audioTrack) audioTrack.enabled = false
        session.media = { ...session.media, audio: false }
    }
    if (overrides.initialVideo === false) {
        const videoTrack = trackOfKind(session.localStream, 'video')
        if (videoTrack) videoTrack.enabled = false
        session.media = { ...session.media, video: false }
    }
}

export async function updateSessionTrackEnabled({
    session,
    isCurrent,
    mediaAdapter,
    kind,
    enabled,
    onCamerasRefresh
}) {
    const track = trackOfKind(session.localStream, kind)
    if (track) {
        if (session.mesh) session.mesh.setLocalTrackEnabled(kind, enabled)
        else track.enabled = enabled
    } else if (enabled) {
        const capture = await mediaAdapter.acquireLocalStream({
            audio: kind === 'audio',
            video: kind === 'video'
        })
        const capturedTrack = trackOfKind(capture, kind)
        if (!isCurrent() || !capturedTrack) {
            mediaAdapter.stopLocalStream(capture)
            if (!isCurrent()) return false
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
            onCamerasRefresh?.()
        }
        session.mesh?.addLocalTrack(capturedTrack, session.localStream)
    }

    session.media = { ...session.media, [kind]: enabled }
    return true
}

export async function switchSessionCamera({
    session,
    isCurrent,
    mediaAdapter,
    deviceId,
    onMediaChanged
}) {
    const previousTrack = trackOfKind(session.localStream, 'video')
    if (previousTrack && previousTrack.getSettings?.().deviceId === deviceId) return true

    let capture
    try {
        capture = await mediaAdapter.selectLocalCamera(session.localStream, deviceId)
        if (!isCurrent()) {
            mediaAdapter.stopLocalStream(capture)
            return false
        }

        session.selectedCameraId = deviceId
        if (!capture) return true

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
            onMediaChanged?.()
        }

        return isCurrent()
    } catch (error) {
        mediaAdapter.stopLocalStream(capture)
        throw error
    }
}
