import React from 'react'
import Snow from '@snowsuite/expo-snowui'
import pkg from '../../package.json'
import { config } from 'snowchat'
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
    const { CurrentPage, currentRoute } = Snow.useSnowContext()
    if (currentRoute.routePath === routes.signIn || currentRoute.routePath === '/') {
        return <CurrentPage />
    }
    return <AuthPageLoader />
}

export default function PageLoader() {
    return (
        <SnowApp DEBUG_SNOW={config.debugSnowui} snowStyle={appStyle} routePaths={routes} routePages={pages} initialRoutePath={routes.signIn} fullscreen={false}>
            <PageWrapper />
        </SnowApp>
    )
}
