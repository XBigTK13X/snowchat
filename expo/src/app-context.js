import React from 'react'
import * as Linking from 'expo-linking'
import Snow from '@snowsuite/expo-snowui'
import uuid from 'react-native-uuid'
import constants from './constant.js'
import { parseDeepLink } from './deep-link.js'
import { SnowChatWsClient } from './ws-client.js'

const AppContext = React.createContext(null)
const { storageKey } = constants
const getOfflineStatus = () => 'disconnected'

function getServerOrigin(value) {
    if (typeof value !== 'string') return null

    const input = value.trim().replace(/^https?:/i, protocol => protocol.toLowerCase())
    if (!/^https?:\/\/[^/\s@?#]+(?:\/[^\s?#]*)?$/.test(input) || input.includes('\\')) return null

    try {
        const url = new URL(input)
        if (!url.hostname) return null
        return url.origin
    } catch {
        return null
    }
}

function parseStoredJson(value) {
    if (typeof value !== 'string') return value
    try {
        return JSON.parse(value)
    } catch {
        return value
    }
}

function normalizeClientOptions(options) {
    return {
        defaultVideo: typeof options?.defaultVideo === 'boolean' ? options.defaultVideo : false,
        defaultAudio: typeof options?.defaultAudio === 'boolean' ? options.defaultAudio : true
    }
}

function loadProfile() {
    const storedName = Snow.loadData(storageKey.displayName)
    const decodedName = typeof storedName === 'string' && storedName.startsWith('"')
        ? parseStoredJson(storedName)
        : storedName

    return {
        webApiUrl: getServerOrigin(Snow.loadData(storageKey.webApiUrl)),
        displayName: decodedName == null ? '' : String(decodedName).trim(),
        storedDeviceId: Snow.loadData(storageKey.deviceId),
        clientOptions: normalizeClientOptions(parseStoredJson(Snow.loadData(storageKey.clientOptions)))
    }
}

export function useAppContext() {
    const value = React.useContext(AppContext)
    if (!value) throw new Error('useAppContext must be used within AppContextProvider')
    return value
}

export function AppContextProvider({ children }) {
    const [profile] = React.useState(loadProfile)
    const [{ webApiUrl, displayName }, setIdentity] = React.useState(profile)
    const [deviceId] = React.useState(() => String(profile.storedDeviceId || uuid.v4()))
    const [clientOptions, setOptions] = React.useState(profile.clientOptions)
    const [pendingDeepLink, setPendingDeepLink] = React.useState(null)

    const wsClient = React.useMemo(() => {
        if (!webApiUrl || !displayName) return null

        const url = webApiUrl.replace(/^http/, 'ws') + '/ws'
        return new SnowChatWsClient({ url, peerId: deviceId, displayName })
    }, [webApiUrl, displayName, deviceId])

    const connectionStatus = React.useSyncExternalStore(
        React.useCallback(handler => wsClient?.subscribeStatus(handler) ?? (() => {}), [wsClient]),
        React.useCallback(() => wsClient?.getStatus() ?? getOfflineStatus(), [wsClient]),
        getOfflineStatus
    )

    React.useEffect(() => {
        if (!profile.storedDeviceId) {
            Snow.saveData(storageKey.deviceId, deviceId).catch(error => console.error(error))
        }
    }, [deviceId, profile.storedDeviceId])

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

    const completeSignIn = async ({ webApiUrl, displayName }) => {
        const origin = getServerOrigin(webApiUrl)
        const name = typeof displayName === 'string' ? displayName.trim() : ''
        if (!origin || !name) throw new Error('Enter an HTTP or HTTPS server URL and a display name')

        await Promise.all([
            Snow.saveData(storageKey.webApiUrl, origin),
            Snow.saveData(storageKey.displayName, JSON.stringify(name))
        ])
        setIdentity({ webApiUrl: origin, displayName: name })
    }

    const signOut = async () => {
        await Snow.saveData(storageKey.displayName, null)
        setIdentity({ webApiUrl, displayName: '' })
        setPendingDeepLink(null)
    }

    const setClientOptions = async options => {
        const updated = normalizeClientOptions({ ...clientOptions, ...options })
        await Snow.saveData(storageKey.clientOptions, JSON.stringify(updated))
        setOptions(updated)
    }

    const value = {
        webApiUrl,
        displayName,
        deviceId,
        clientOptions,
        setClientOptions,
        pendingDeepLink,
        setPendingDeepLink,
        completeSignIn,
        signOut,
        wsClient,
        connectionStatus
    }

    return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
