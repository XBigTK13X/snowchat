import { useKeepAwake } from 'expo-keep-awake'
import Common from '../../../common'
import { useAppContext } from '../../../app-context'
import { useCallContext } from '../../../call-context'
import CallControls from '../../../comp/call-controls'
import CallTile from '../../../comp/call-tile'
import { screenStyle } from '../../../comp/screen-style'
import { routes } from '../../../routes'

const { React, ScrollView, Snow, Text, useWindowDimensions } = Common

const styles = {
    body: { flex: 1, minHeight: 0, gap: 8 },
    scroll: { flex: 1 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
    single: { width: '100%', maxWidth: 480 },
    twoColumns: { width: '48%' },
    threeColumns: { width: '32%' }
}

function KeepCallAwake() {
    useKeepAwake()
    return null
}

function routeFlag(value) {
    if (value === true || value === 'true' || value === '1') return true
    if (value === false || value === 'false' || value === '0') return false
    return undefined
}

export default function CallPage() {
    const { currentRoute, navPush } = Common.useSnowContext()
    const { displayName } = useAppContext()
    const {
        activeRoomId, callStatus, callError, localStream, remotePeers, audioEnabled, videoEnabled,
        joinRoom, leaveRoom, toggleAudio, toggleVideo, switchCamera
    } = useCallContext()
    const { width } = useWindowDimensions()
    const params = currentRoute.routeParams ?? {}
    const roomId = Common.util.sanitizeRoomId(params.roomId)
    const autoJoin = routeFlag(params.autoJoin)
    const initialAudio = routeFlag(params.initialAudio)
    const initialVideo = routeFlag(params.initialVideo)
    const joinLatest = React.useRef(joinRoom)
    joinLatest.current = joinRoom

    React.useEffect(() => {
        if (!roomId) return
        if (autoJoin) joinLatest.current(roomId, { initialAudio, initialVideo })
        return leaveRoom
    }, [roomId, autoJoin, initialAudio, initialVideo, leaveRoom])

    const start = () => joinRoom(roomId, { initialAudio, initialVideo })
    const hangUp = () => {
        leaveRoom()
        navPush({ path: routes.chat, func: false })
    }

    const active = Boolean(roomId && activeRoomId === roomId)
    const tileStyle = remotePeers.length > 1 && width >= 760
        ? styles.threeColumns
        : remotePeers.length > 0 && width >= 390 ? styles.twoColumns : styles.single

    return (
        <Snow.View style={screenStyle.screen} focusKey="call-page">
            {active ? <KeepCallAwake /> : null}
            <Snow.Text style={screenStyle.title}>{roomId || 'Call'}</Snow.Text>
            {!roomId ? <Text style={screenStyle.error} accessibilityRole="alert">Invalid room name.</Text> : null}
            {callError ? <Text style={screenStyle.error} accessibilityRole="alert">{callError}</Text> : null}
            {active ? (
                <Snow.View style={styles.body}>
                    {callStatus !== 'in_call' ? (
                        <Text style={screenStyle.muted} accessibilityLiveRegion="polite">
                            {callStatus === 'reconnecting' ? 'Reconnecting...' : 'Connecting...'}
                        </Text>
                    ) : null}
                    {callStatus === 'in_call' && !remotePeers.length ? <Text style={screenStyle.muted}>Waiting for others to join.</Text> : null}
                    <ScrollView style={styles.scroll} contentContainerStyle={styles.grid}>
                        <CallTile local displayName={displayName} stream={localStream} audio={audioEnabled} video={videoEnabled} style={tileStyle} />
                        {remotePeers.map(peer => (
                            <CallTile key={peer.peerId} {...peer} style={tileStyle} />
                        ))}
                    </ScrollView>
                    <CallControls
                        audio={audioEnabled}
                        video={videoEnabled}
                        ready={callStatus !== 'joining'}
                        onToggleAudio={toggleAudio}
                        onToggleVideo={toggleVideo}
                        onFlipCamera={switchCamera}
                        onHangUp={hangUp}
                    />
                </Snow.View>
            ) : (
                <Snow.View style={screenStyle.row}>
                    {roomId ? <Snow.TextButton xx={0} yy={0} title="Join Call" onPress={start} style={screenStyle.primary} /> : null}
                    <Snow.TextButton xx={1} yy={0} title="Back to Chat" onPress={hangUp} />
                </Snow.View>
            )}
        </Snow.View>
    )
}
