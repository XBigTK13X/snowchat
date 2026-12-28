import { useKeepAwake } from 'expo-keep-awake'
import Common from '../common'
import { useAppContext } from '../app-context'
import { useChatContext } from '../chat-context'
import { useCallContext } from '../call-context'
import CallControls from '../comp/call-controls'
import { computeCallGridLayout } from '../comp/call-grid-layout'
import CallTile from '../comp/call-tile'
import { screenStyle } from '../comp/screen-style'
import { VideoStreamView } from '../webrtc/media-adapter'

const { React, ScrollView, Snow, Text, View, isWeb, useWindowDimensions } = Common

const gridGap = 8

const styles = {
    container: { flex: 1, minHeight: 0, width: '100%' },
    fullscreenHost: { flex: 1, minHeight: 0, width: '100%', backgroundColor: '#000000' },
    fullscreenTile: { flex: 1, width: '100%', height: '100%' },
    hiddenAudioHost: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
    hiddenAudio: { width: 1, height: 1 },
    body: { flex: 1, minHeight: 0, gap: 6 },
    gridHost: { flex: 1, minHeight: 0, width: '100%' },
    scroll: { flex: 1 },
    scrollContent: { flexGrow: 1, justifyContent: 'center' },
    grid: {
        flex: 1,
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignContent: 'center',
        gap: gridGap
    },
    gridScrollable: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: gridGap
    }
}

function KeepCallAwake() {
    useKeepAwake()
    return null
}

export default function CallPage() {
    const { displayName, discoveryStatus, retryDiscovery } = useAppContext()
    const { room } = useChatContext()
    const {
        inCall, callStatus, callError, localStream, localVideoTrackId,
        localMirrored, cameras, activeCameraId, remotePeers, audioEnabled, videoEnabled,
        fullscreenTileId, isFullscreen,
        toggleAudio, toggleVideo, flipCamera, selectCamera, toggleFullscreenTile, exitFullscreen
    } = useCallContext()
    const { addBackListener, removeBackListener } = Snow.useInputContext()
    const { width: windowWidth, height: windowHeight } = useWindowDimensions()
    const [gridSize, setGridSize] = React.useState({ width: 0, height: 0 })

    React.useEffect(() => {
        if (!isFullscreen) return undefined
        const backKey = addBackListener(() => {
            exitFullscreen()
            return true
        })
        return () => removeBackListener(backKey)
    }, [isFullscreen, addBackListener, removeBackListener, exitFullscreen])

    React.useEffect(() => {
        if (!isWeb || !isFullscreen || typeof globalThis.addEventListener !== 'function') return undefined
        const onKeyDown = event => {
            if (event.key === 'Escape') exitFullscreen()
        }
        globalThis.addEventListener('keydown', onKeyDown)
        return () => globalThis.removeEventListener('keydown', onKeyDown)
    }, [isFullscreen, exitFullscreen])

    const handleGridLayout = React.useCallback(({ nativeEvent }) => {
        const nextWidth = Math.floor(nativeEvent.layout.width)
        const nextHeight = Math.floor(nativeEvent.layout.height)
        setGridSize(current => (
            current.width === nextWidth && current.height === nextHeight
                ? current
                : { width: nextWidth, height: nextHeight }
        ))
    }, [])

    const tiles = [
        {
            id: 'local',
            local: true,
            displayName,
            stream: localStream,
            trackId: localVideoTrackId,
            mirrored: localMirrored,
            audio: audioEnabled,
            video: videoEnabled
        },
        ...remotePeers.map(peer => ({
            ...peer,
            id: peer.peerId,
            local: false
        }))
    ]

    if (inCall && isFullscreen) {
        const activeTile = tiles.find(tile => tile.id === fullscreenTileId)
        const backgroundRemotePeers = isWeb
            ? remotePeers.filter(peer => peer.peerId !== fullscreenTileId && Boolean(peer.stream))
            : []

        if (activeTile) {
            return (
                <Snow.View style={styles.fullscreenHost} focusKey="call-fullscreen">
                    <KeepCallAwake />
                    <CallTile
                        key={activeTile.id}
                        {...activeTile}
                        fullscreen
                        focusStart
                        focusKey="fullscreen-tile"
                        xx={0}
                        yy={0}
                        onPress={exitFullscreen}
                        style={styles.fullscreenTile}
                    />
                    {backgroundRemotePeers.length ? (
                        <View pointerEvents="none" style={styles.hiddenAudioHost}>
                            {backgroundRemotePeers.map(peer => (
                                <VideoStreamView
                                    key={peer.peerId}
                                    stream={peer.stream}
                                    trackId={peer.stream?.getAudioTracks?.()[0]?.id ?? null}
                                    muted={peer.audio === false}
                                    style={styles.hiddenAudio}
                                />
                            ))}
                        </View>
                    ) : null}
                </Snow.View>
            )
        }
    }

    const availableWidth = gridSize.width > 0 ? gridSize.width : Math.max(0, windowWidth - 16)
    const availableHeight = gridSize.height > 0 ? gridSize.height : Math.max(240, windowHeight - 160)
    const gridLayout = computeCallGridLayout({
        tileCount: tiles.length,
        width: availableWidth,
        height: availableHeight,
        gap: gridGap
    })
    const tileDimensions = { width: gridLayout.tileWidth, height: gridLayout.tileHeight }

    const tileNodes = tiles.map((tile, tileIndex) => (
        <CallTile
            key={tile.id}
            {...tile}
            focusKey={tile.local ? 'tile-local' : `tile-${tile.peerId}`}
            xx={tileIndex % gridLayout.columns}
            yy={Math.floor(tileIndex / gridLayout.columns)}
            onPress={() => toggleFullscreenTile(tile.id)}
            style={tileDimensions}
        />
    ))

    const roomSummaryText = room.participant_names.length
        ? `In call: ${room.participant_names.join(', ')}`
        : null

    return (
        <View style={styles.container}>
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
                        <View style={styles.gridHost} onLayout={handleGridLayout}>
                            {gridLayout.scrollable ? (
                                <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
                                    <Snow.View style={styles.gridScrollable} focusKey="call-grid">
                                        {tileNodes}
                                    </Snow.View>
                                </ScrollView>
                            ) : (
                                <Snow.View style={styles.grid} focusKey="call-grid">
                                    {tileNodes}
                                </Snow.View>
                            )}
                        </View>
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
                        <Text style={screenStyle.muted} accessibilityLiveRegion="polite">Joining room...</Text>
                        {roomSummaryText ? <Text style={screenStyle.muted}>{roomSummaryText}</Text> : null}
                    </Snow.View>
                )}
            </Snow.View>
        </View>
    )
}
