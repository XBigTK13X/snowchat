import { useKeepAwake } from 'expo-keep-awake'
import Common from '../common'
import { useAppContext } from '../app-context'
import { useChatContext } from '../chat-context'
import { useCallContext } from '../call-context'
import CallControls from '../comp/call-controls'
import CallTile from '../comp/call-tile'
import { screenStyle } from '../comp/screen-style'

const { React, ScrollView, Snow, Text, View, useWindowDimensions } = Common

const styles = {
    container: { flex: 1, minHeight: 0 },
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

export default function CallPage() {
    const { displayName, wsClient, discoveryStatus, retryDiscovery, pendingDeepLink } = useAppContext()
    const { room } = useChatContext()
    const {
        inCall, callStatus, callError, hasLeftCall, localStream, localVideoTrackId,
        localMirrored, cameras, activeCameraId, remotePeers, audioEnabled, videoEnabled,
        joinRoom, leaveRoom, toggleAudio, toggleVideo, flipCamera, selectCamera
    } = useCallContext()
    const { width: windowWidth } = useWindowDimensions()
    const [paneWidth, setPaneWidth] = React.useState(windowWidth)
    const joinLatest = React.useRef(joinRoom)
    joinLatest.current = joinRoom

    React.useEffect(() => {
        if (!wsClient || inCall || hasLeftCall || pendingDeepLink) return
        joinLatest.current()
    }, [wsClient, inCall, hasLeftCall, pendingDeepLink])

    const availableWidth = paneWidth || windowWidth
    const tileStyle = remotePeers.length > 1 && availableWidth >= 760
        ? styles.threeColumns
        : remotePeers.length > 0 && availableWidth >= 390 ? styles.twoColumns : styles.single

    const roomSummaryText = room.participant_names.length
        ? `In call: ${room.participant_names.join(', ')}`
        : 'No one is in the call yet.'

    return (
        <View style={styles.container} onLayout={({ nativeEvent }) => setPaneWidth(nativeEvent.layout.width)}>
            <Snow.View style={screenStyle.screen} focusKey="call-page">
                {inCall ? <KeepCallAwake /> : null}
                {callError ? <Text style={screenStyle.error} accessibilityRole="alert">{callError}</Text> : null}
                {inCall ? (
                    <Snow.View style={styles.body}>
                        {callStatus !== 'in_call' ? (
                            <Text style={screenStyle.muted} accessibilityLiveRegion="polite">
                                {callStatus === 'reconnecting' ? 'Reconnecting...' : 'Connecting...'}
                            </Text>
                        ) : null}
                        {callStatus === 'in_call' && !remotePeers.length ? (
                            <Text style={screenStyle.muted}>Waiting for others to join.</Text>
                        ) : null}
                        <ScrollView style={styles.scroll} contentContainerStyle={styles.grid}>
                            <CallTile
                                local
                                displayName={displayName}
                                stream={localStream}
                                trackId={localVideoTrackId}
                                mirrored={localMirrored}
                                audio={audioEnabled}
                                video={videoEnabled}
                                style={tileStyle}
                            />
                            {remotePeers.map(peer => (
                                <CallTile key={peer.peerId} {...peer} style={tileStyle} />
                            ))}
                        </ScrollView>
                        <CallControls
                            audio={audioEnabled}
                            video={videoEnabled}
                            ready={callStatus !== 'joining'}
                            cameras={cameras}
                            activeCameraId={activeCameraId}
                            onToggleAudio={toggleAudio}
                            onToggleVideo={toggleVideo}
                            onFlipCamera={flipCamera}
                            onSelectCamera={selectCamera}
                            onHangUp={leaveRoom}
                        />
                    </Snow.View>
                ) : discoveryStatus === 'searching' ? (
                    <Snow.View style={screenStyle.panel}>
                        <Text style={screenStyle.muted}>Searching local network for a Snowchat server...</Text>
                    </Snow.View>
                ) : discoveryStatus === 'not_found' ? (
                    <Snow.View style={screenStyle.panel}>
                        <Text style={screenStyle.error} accessibilityRole="alert">
                            No Snowchat server found on the local network.
                        </Text>
                        <Snow.View style={screenStyle.row}>
                            <Snow.TextButton
                                xx={0}
                                yy={0}
                                title="Retry Search"
                                style={screenStyle.primary}
                                onPress={retryDiscovery}
                            />
                        </Snow.View>
                    </Snow.View>
                ) : (
                    <Snow.View style={screenStyle.panel}>
                        <Text style={screenStyle.muted}>{roomSummaryText}</Text>
                        <Snow.View style={screenStyle.row}>
                            <Snow.TextButton
                                xx={0}
                                yy={0}
                                title="Join Call"
                                style={screenStyle.primary}
                                onPress={() => joinRoom()}
                            />
                        </Snow.View>
                    </Snow.View>
                )}
            </Snow.View>
        </View>
    )
}
