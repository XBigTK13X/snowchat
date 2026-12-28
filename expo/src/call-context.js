import React from 'react'
import { useAppContext } from './app-context.js'
import { resolveFullscreenTileId } from './comp/call-grid-layout.js'
import { idleCall, RoomSessionController } from './room-session.js'
import {
    acquireLocalStream,
    getWebRtcRuntime,
    listVideoInputs,
    selectLocalCamera,
    stopLocalStream,
    subscribeDeviceChanges
} from './webrtc/media-adapter'

const CallContext = React.createContext(null)

const mediaAdapter = {
    acquireLocalStream,
    getWebRtcRuntime,
    selectLocalCamera,
    stopLocalStream
}

export function useCallContext() {
    const value = React.useContext(CallContext)
    if (!value) throw new Error('useCallContext must be used within CallContextProvider')
    return value
}

export function CallContextProvider({ children }) {
    const { wsClient, appState, pendingDeepLink, setPendingDeepLink } = useAppContext()
    const controllerRef = React.useRef(null)
    const wsClientRef = React.useRef(wsClient)
    wsClientRef.current = wsClient
    const appStateRef = React.useRef(appState)
    appStateRef.current = appState

    const [call, setCall] = React.useState(idleCall)
    const [callError, setCallError] = React.useState(null)
    const [localMirrored, setLocalMirrored] = React.useState(true)
    const [cameras, setCameras] = React.useState([])
    const [fullscreenTileId, setFullscreenTileId] = React.useState(null)

    const activeFullscreenTileId = resolveFullscreenTileId(fullscreenTileId, call.inCall, call.remotePeers)

    React.useEffect(() => {
        if (fullscreenTileId !== null && activeFullscreenTileId === null) {
            setFullscreenTileId(null)
        }
    }, [fullscreenTileId, activeFullscreenTileId])

    const refreshCameras = React.useCallback(async () => {
        try {
            const found = await listVideoInputs()
            setCameras(found)
        } catch {
            setCameras([])
        }
    }, [])

    React.useEffect(() => {
        refreshCameras()
        return subscribeDeviceChanges(refreshCameras)
    }, [refreshCameras])

    React.useEffect(() => {
        const controller = new RoomSessionController({
            mediaAdapter,
            initialAppState: appStateRef.current,
            onStateChange: setCall,
            onErrorChange: setCallError,
            onCamerasRefresh: refreshCameras
        })
        controllerRef.current = controller
        controller.setClient(wsClientRef.current)

        return () => {
            controller.destroy()
            if (controllerRef.current === controller) {
                controllerRef.current = null
            }
        }
    }, [refreshCameras])

    React.useEffect(() => {
        controllerRef.current?.setClient(wsClient)
    }, [wsClient])

    React.useEffect(() => {
        controllerRef.current?.setAppState(appState)
    }, [appState])

    React.useEffect(() => {
        if (!pendingDeepLink || !controllerRef.current) return
        controllerRef.current.applyDeepLink(pendingDeepLink)
        setPendingDeepLink(current => current === pendingDeepLink ? null : current)
    }, [pendingDeepLink, setPendingDeepLink])

    const toggleAudio = React.useCallback(() => {
        return controllerRef.current?.toggleAudio() ?? Promise.resolve(false)
    }, [])

    const toggleVideo = React.useCallback(() => {
        return controllerRef.current?.toggleVideo() ?? Promise.resolve(false)
    }, [])

    const flipCamera = React.useCallback(() => {
        setLocalMirrored(mirrored => !mirrored)
    }, [])

    const selectCamera = React.useCallback(deviceId => {
        return controllerRef.current?.selectCamera(deviceId) ?? Promise.resolve(false)
    }, [])

    const toggleFullscreenTile = React.useCallback(tileId => {
        setFullscreenTileId(current => current === tileId ? null : tileId)
    }, [])

    const exitFullscreen = React.useCallback(() => {
        setFullscreenTileId(null)
    }, [])

    const value = {
        ...call,
        callError,
        localMirrored,
        cameras,
        fullscreenTileId: activeFullscreenTileId,
        isFullscreen: activeFullscreenTileId !== null,
        toggleAudio,
        toggleVideo,
        flipCamera,
        selectCamera,
        toggleFullscreenTile,
        exitFullscreen
    }
    return <CallContext.Provider value={value}>{children}</CallContext.Provider>
}
