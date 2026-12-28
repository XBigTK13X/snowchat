import React from 'react'
import { AppState, Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Linking from 'expo-linking'
import Snow from '@snowsuite/expo-snowui'
import uuid from 'react-native-uuid'
import constants from './constant.js'
import { parseDeepLink } from './deep-link.js'
import { discoverServer, normalizeOrigin } from './server-discovery.js'
import { config } from './settings.js'
import { generateDefaultDisplayName } from './util.js'
import { SnowChatWsClient } from './ws-client.js'

const AppContext = React.createContext(null)
const { storageKey } = constants
const getOfflineStatus = () => 'disconnected'
const retryDiscoveryDelayMs = 5000

function parseStoredJson(value) {
    if (typeof value !== 'string') return value
    try {
        return JSON.parse(value)
    } catch {
        return value
    }
}

function loadProfile() {
    const storedDeviceId = Snow.loadData(storageKey.deviceId)
    const deviceId = String(storedDeviceId || uuid.v4())
    const storedName = Snow.loadData(storageKey.displayName)
    const decodedName = typeof storedName === 'string' && storedName.startsWith('"')
        ? parseStoredJson(storedName)
        : storedName
    const trimmedName = decodedName == null ? '' : String(decodedName).trim()

    return {
        savedWebApiUrl: normalizeOrigin(Snow.loadData(storageKey.webApiUrl)),
        displayName: trimmedName || generateDefaultDisplayName(deviceId),
        hasStoredName: Boolean(trimmedName),
        deviceId,
        hasStoredDeviceId: Boolean(storedDeviceId)
    }
}

function getExpoHostUri() {
    return (
        Constants.expoConfig?.hostUri
        ?? Constants.manifest2?.extra?.expoGo?.debuggerHost
        ?? Constants.linkingUri
        ?? null
    )
}

export function useAppContext() {
    const value = React.useContext(AppContext)
    if (!value) throw new Error('useAppContext must be used within AppContextProvider')
    return value
}

export function AppContextProvider({ children }) {
    const [profile] = React.useState(loadProfile)
    const [webApiUrl, setWebApiUrl] = React.useState(null)
    const [discoveryStatus, setDiscoveryStatus] = React.useState('searching')
    const [discoveryAttempt, setDiscoveryAttempt] = React.useState(0)
    const [displayName, setDisplayName] = React.useState(profile.displayName)
    const [pendingDeepLink, setPendingDeepLink] = React.useState(null)
    const [appState, setAppState] = React.useState(() => AppState.currentState ?? 'active')
    const displayNameRef = React.useRef(displayName)
    displayNameRef.current = displayName
    const discoveryStatusRef = React.useRef(discoveryStatus)
    discoveryStatusRef.current = discoveryStatus

    React.useEffect(() => {
        if (!profile.hasStoredDeviceId) {
            Snow.saveData(storageKey.deviceId, profile.deviceId).catch(error => console.error(error))
        }
        if (!profile.hasStoredName) {
            Snow.saveData(storageKey.displayName, JSON.stringify(profile.displayName)).catch(error => console.error(error))
        }
    }, [profile])

    React.useEffect(() => {
        const controller = new AbortController()
        let retryTimer = null
        let active = true

        setDiscoveryStatus('searching')
        discoverServer({
            location: Platform.OS === 'web' ? globalThis.location ?? null : null,
            hostUri: Platform.OS === 'web' ? null : getExpoHostUri(),
            platformOs: Platform.OS,
            configuredUrls: [config.vondoomWebApiUrl, config.beastWebApiUrl],
            savedUrl: profile.savedWebApiUrl,
            ports: [config.apiPort, config.proxyPort],
            signal: controller.signal
        }).then(foundUrl => {
            if (!active || controller.signal.aborted) return
            if (foundUrl) {
                setWebApiUrl(foundUrl)
                setDiscoveryStatus('ready')
                Snow.saveData(storageKey.webApiUrl, foundUrl).catch(error => console.error(error))
            } else {
                setWebApiUrl(null)
                setDiscoveryStatus('not_found')
                retryTimer = setTimeout(() => {
                    if (active) setDiscoveryAttempt(attempt => attempt + 1)
                }, retryDiscoveryDelayMs)
            }
        }).catch(() => {
            if (!active || controller.signal.aborted) return
            setDiscoveryStatus('not_found')
        })

        return () => {
            active = false
            controller.abort()
            if (retryTimer !== null) clearTimeout(retryTimer)
        }
    }, [discoveryAttempt, profile.savedWebApiUrl])

    const wsClient = React.useMemo(() => {
        if (!webApiUrl) return null

        const url = webApiUrl.replace(/^http/, 'ws') + '/ws'
        return new SnowChatWsClient({ url, peerId: profile.deviceId, displayName: displayNameRef.current })
    }, [webApiUrl, profile.deviceId])
    const wsClientRef = React.useRef(wsClient)
    wsClientRef.current = wsClient

    React.useEffect(() => {
        const subscription = AppState.addEventListener('change', nextState => {
            setAppState(nextState)
            if (nextState === 'active') {
                if (discoveryStatusRef.current === 'not_found') {
                    setDiscoveryAttempt(attempt => attempt + 1)
                }
                wsClientRef.current?.retryNow()
            }
        })

        return () => {
            subscription?.remove?.()
        }
    }, [])

    const connectionStatus = React.useSyncExternalStore(
        React.useCallback(handler => wsClient?.subscribeStatus(handler) ?? (() => {}), [wsClient]),
        React.useCallback(() => wsClient?.getStatus() ?? getOfflineStatus(), [wsClient]),
        getOfflineStatus
    )

    React.useEffect(() => {
        if (!wsClient) return

        wsClient.connect()
        return () => wsClient.disconnect()
    }, [wsClient])

    React.useEffect(() => {
        let active = true
        let receivedWarmLink = false

        const subscription = Linking.addEventListener('url', ({ url }) => {
            if (!active) return
            const link = parseDeepLink(url)
            if (!link) return

            receivedWarmLink = true
            setPendingDeepLink(link)
        })

        Linking.getInitialURL().then(url => {
            if (!active || receivedWarmLink) return
            const link = parseDeepLink(url)
            if (link) setPendingDeepLink(link)
        }).catch(error => {
            if (active) console.error(error)
        })

        return () => {
            active = false
            subscription.remove()
        }
    }, [])

    const updateDisplayName = async nextName => {
        const trimmed = typeof nextName === 'string' ? nextName.trim() : ''
        if (!trimmed) throw new Error('Enter a display name')

        await Snow.saveData(storageKey.displayName, JSON.stringify(trimmed))
        displayNameRef.current = trimmed
        setDisplayName(trimmed)
        wsClient?.setDisplayName(trimmed)
    }

    const retryDiscovery = React.useCallback(() => {
        setDiscoveryAttempt(attempt => attempt + 1)
    }, [])

    const value = {
        webApiUrl,
        discoveryStatus,
        retryDiscovery,
        displayName,
        updateDisplayName,
        deviceId: profile.deviceId,
        pendingDeepLink,
        setPendingDeepLink,
        appState,
        isForeground: appState === 'active',
        wsClient,
        connectionStatus
    }

    return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
