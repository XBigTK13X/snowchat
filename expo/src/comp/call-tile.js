import Common from '../common'
import { VideoStreamView } from '../webrtc/media-adapter'

const { React, Pressable, Snow, Text, View, isWeb } = Common

const styles = {
    tile: { backgroundColor: '#171717', borderRadius: 12, overflow: 'hidden' },
    tileFullscreen: { borderRadius: 0 },
    tileFocused: { borderWidth: 3, borderColor: '#7DD3FC' },
    mediaLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    video: { width: '100%', height: '100%' },
    audio: { position: 'absolute', width: 1, height: 1, opacity: 0 },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#164E63', justifyContent: 'center', alignItems: 'center' },
    initials: { color: '#E0F2FE', fontSize: 26, fontWeight: '700' },
    badges: { position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    badge: { color: '#F1F5F9', backgroundColor: '#000000B3', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12 }
}

const iceLabels = {
    new: 'Connecting...',
    checking: 'Connecting...',
    disconnected: 'Reconnecting...',
    failed: 'Reconnecting...',
    closed: 'Disconnected'
}

export default function CallTile({
    displayName,
    stream,
    trackId,
    mirrored = false,
    audio,
    video,
    iceState,
    local = false,
    fullscreen = false,
    focusKey,
    focusStart = false,
    xx,
    yy,
    parentPath,
    onPress,
    style
}) {
    const { focusWrap, isFocused } = Snow.useFocusContext('call-tile', {
        canFocus: Boolean(onPress),
        focusKey,
        focusStart,
        xx,
        yy,
        parentPath,
        onPress
    })

    const safeName = typeof displayName === 'string' ? displayName : ''
    const initials = safeName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0] ?? '').join('').toUpperCase()
    const videoTracks = stream?.getVideoTracks() ?? []
    const activeTrackId = trackId ?? videoTracks[0]?.id ?? null
    const showVideo = Boolean(video && videoTracks.length)
    const playRemoteAudio = isWeb && !local && Boolean(stream)
    const statusBadge = iceLabels[iceState] ?? null
    const showBadges = Boolean(statusBadge || audio === false)
    const label = local ? `${safeName} (you)` : safeName

    const tileStyle = [
        styles.tile,
        fullscreen ? styles.tileFullscreen : null,
        isFocused && !fullscreen ? styles.tileFocused : null,
        style
    ]

    return focusWrap(
        <Pressable
            style={tileStyle}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={fullscreen ? `Exit fullscreen for ${label}` : `Expand ${label}`}
        >
            {showVideo || playRemoteAudio ? (
                <View pointerEvents="none" style={styles.mediaLayer}>
                    <VideoStreamView
                        stream={stream}
                        trackId={activeTrackId}
                        muted={local || audio === false}
                        mirror={local ? mirrored : false}
                        style={showVideo ? styles.video : styles.audio}
                    />
                </View>
            ) : null}
            {showVideo ? null : (
                <View pointerEvents="none" style={styles.center}>
                    <View style={styles.avatar}>
                        <Text style={styles.initials}>{initials}</Text>
                    </View>
                </View>
            )}
            {showBadges ? (
                <View pointerEvents="none" style={styles.badges}>
                    {statusBadge ? <Text style={styles.badge}>{statusBadge}</Text> : null}
                    {audio === false ? <Text style={styles.badge}>Muted</Text> : null}
                </View>
            ) : null}
        </Pressable>
    )
}
