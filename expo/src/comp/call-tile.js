import Common from '../common'
import { VideoStreamView } from '../webrtc/media-adapter'

const { React, Snow, Text, View, isWeb } = Common

const styles = {
    tile: { minHeight: 176, aspectRatio: 4 / 3, backgroundColor: '#171717', borderRadius: 12, overflow: 'hidden' },
    video: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
    audio: { position: 'absolute', width: 1, height: 1, opacity: 0 },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    avatar: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#164E63', justifyContent: 'center', alignItems: 'center' },
    initials: { color: '#E0F2FE', fontSize: 22, fontWeight: '700' },
    footer: { backgroundColor: '#000000CC', padding: 8, gap: 4 },
    name: { color: '#F1F5F9', fontWeight: '700' },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    badge: { color: '#F1F5F9', backgroundColor: '#334155', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, fontSize: 12 }
}

const iceLabels = {
    new: 'Connecting...',
    checking: 'Connecting...',
    disconnected: 'Reconnecting...',
    failed: 'Reconnecting...',
    closed: 'Disconnected'
}

export default function CallTile({ displayName, stream, trackId, mirrored = false, audio, video, iceState, local = false, style }) {
    const initials = displayName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0] ?? '').join('').toUpperCase()
    const videoTracks = stream?.getVideoTracks() ?? []
    const activeTrackId = trackId ?? videoTracks[0]?.id ?? null
    const showVideo = Boolean(video && videoTracks.length)
    const playRemoteAudio = isWeb && !local && Boolean(stream)

    return (
        <View style={[styles.tile, style]}>
            {showVideo || playRemoteAudio ? (
                <VideoStreamView
                    stream={stream}
                    trackId={activeTrackId}
                    muted={local || audio === false}
                    mirror={local ? mirrored : false}
                    style={showVideo ? styles.video : styles.audio}
                />
            ) : null}
            <View style={styles.center}>
                {showVideo ? null : (
                    <View style={styles.avatar}>
                        <Text style={styles.initials}>{initials}</Text>
                    </View>
                )}
            </View>
            <View style={styles.footer}>
                <Snow.Text style={styles.name} numberOfLines={1}>{local ? `${displayName} (you)` : displayName}</Snow.Text>
                {iceLabels[iceState] || audio === false ? (
                    <View style={styles.badges}>
                        {iceLabels[iceState] ? <Text style={styles.badge}>{iceLabels[iceState]}</Text> : null}
                        {audio === false ? <Text style={styles.badge}>Muted</Text> : null}
                    </View>
                ) : null}
            </View>
        </View>
    )
}
