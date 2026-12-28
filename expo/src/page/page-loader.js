import React from 'react'
import Snow from '@snowsuite/expo-snowui'
import pkg from '../../package.json'
import { config } from '../settings'
import { AppContextProvider, useAppContext } from '../app-context'
import { ChatContextProvider } from '../chat-context'
import { CallContextProvider } from '../call-context'
import { routes } from '../routes'
import { pages } from '../pages'
import AppShell from './app-shell'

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
    const { pendingDeepLink } = useAppContext()

    const navPushRef = React.useRef(navPush)
    navPushRef.current = navPush
    const routePath = currentRoute.routePath

    React.useEffect(() => {
        if (!pendingDeepLink) return
        if (routePath !== routes.call) {
            navPushRef.current({ path: routes.call, func: false })
        }
    }, [routePath, pendingDeepLink])

    if (!CurrentPage) return null
    return <AppShell />
}

export default function PageLoader() {
    return (
        <SnowApp DEBUG_SNOW={config.debugSnowui} snowStyle={appStyle} routePaths={routes} routePages={pages} initialRoutePath={routes.call} fullscreen={false}>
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
