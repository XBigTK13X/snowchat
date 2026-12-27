import React from 'react'
import Snow from '@snowsuite/expo-snowui'
import pkg from '../../package.json'
import { config } from '../settings'
import { AppContextProvider, useAppContext } from '../app-context'
import { ChatContextProvider } from '../chat-context'
import { CallContextProvider } from '../call-context'
import { routes } from '../routes'
import { pages } from '../pages'
import AuthPageLoader from './auth/auth-page-loader'

const appStyle = {
    color: {
        background: '#000000', text: '#EBEBEB', textDark: '#161616',
        active: '#969696', hover: '#7DD3FC', hoverDark: '#0369A1',
        core: '#0EA5E9', coreDark: '#0369A1', outlineDark: '#3F3F3F',
        fade: '#171717', transparentDark: '#00000099', panel: '#323232'
    }
}

const SnowApp = Snow.createSnowApp({
    sentryUrl: null,
    appName: 'snowchat',
    appVersion: pkg.version
})

function PageWrapper() {
    const { CurrentPage, currentRoute, navPush } = Snow.useSnowContext()
    const { webApiUrl, displayName, clientOptions, pendingDeepLink, setPendingDeepLink } = useAppContext()

    const navPushRef = React.useRef(navPush)
    navPushRef.current = navPush
    const dispatchedLink = React.useRef(null)
    const routePath = currentRoute.routePath
    const routeParams = currentRoute.routeParams

    React.useEffect(() => {
        if (!routePath || !webApiUrl || !displayName || !pendingDeepLink) return

        const params = {
            roomId: pendingDeepLink.roomId,
            autoJoin: true,
            initialVideo: pendingDeepLink.initialVideo ?? clientOptions.defaultVideo,
            initialAudio: pendingDeepLink.initialAudio ?? clientOptions.defaultAudio
        }
        const arrived = routePath === routes.call &&
            Object.entries(params).every(([key, value]) => routeParams?.[key] === value)

        if (arrived) {
            dispatchedLink.current = null
            setPendingDeepLink(current => current === pendingDeepLink ? null : current)
        } else if (dispatchedLink.current !== pendingDeepLink) {
            dispatchedLink.current = pendingDeepLink
            navPushRef.current({ path: routes.call, params, func: false })
        }
    }, [routePath, routeParams, webApiUrl, displayName, pendingDeepLink, clientOptions, setPendingDeepLink])

    if (!CurrentPage) return null
    if (currentRoute.routePath === routes.signIn || currentRoute.routePath === '/') {
        return <CurrentPage />
    }
    return <AuthPageLoader />
}

export default function PageLoader() {
    return (
        <SnowApp DEBUG_SNOW={config.debugSnowui} snowStyle={appStyle} routePaths={routes} routePages={pages} initialRoutePath={routes.signIn} fullscreen={false}>
            <AppContextProvider>
                <ChatContextProvider>
                    <CallContextProvider>
                        <PageWrapper />
                    </CallContextProvider>
                </ChatContextProvider>
            </AppContextProvider>
        </SnowApp>
    )
}
