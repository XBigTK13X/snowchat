import Common from '../../common'
import { useAppContext } from '../../app-context'
import { useChatContext } from '../../chat-context'
import { useCallContext } from '../../call-context'
import { connectionLabels, screenStyle } from '../../comp/screen-style'
import { routes } from '../../routes'

const { React, Snow, Text, View } = Common
const links = [
    { title: 'Chat', path: routes.chat },
    { title: 'Rooms', path: routes.rooms },
    { title: 'Options', path: routes.options }
]

const styles = {
    layout: { flex: 1, minHeight: 0, backgroundColor: '#000000' },
    header: { borderBottomWidth: 1, borderBottomColor: '#323232', padding: 10, gap: 8 },
    headerRow: { justifyContent: 'space-between' },
    status: { color: '#E0F2FE', backgroundColor: '#164E63', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
    banner: { alignSelf: 'stretch' }
}

export default function AuthPageLoader() {
    const { CurrentPage, currentRoute, navPush } = Common.useSnowContext()
    const { webApiUrl, displayName, connectionStatus, signOut } = useAppContext()
    const { rooms } = useChatContext()
    const { leaveRoom } = useCallContext()
    const [error, setError] = React.useState('')
    const [signingOut, setSigningOut] = React.useState(false)
    const authenticated = Boolean(webApiUrl && displayName)
    const activeRoom = rooms.find(room => room.participant_count > 0)
    const showBanner = activeRoom && currentRoute.routePath !== routes.call
    const navPushRef = React.useRef(navPush)
    navPushRef.current = navPush
    const redirectedRef = React.useRef(false)

    React.useEffect(() => {
        if (authenticated) {
            redirectedRef.current = false
            return
        }
        if (!redirectedRef.current) {
            redirectedRef.current = true
            navPushRef.current({ path: routes.signIn, func: false })
        }
    }, [authenticated])

    const disconnect = async () => {
        if (signingOut) return
        setError('')
        setSigningOut(true)
        try {
            leaveRoom()
            await signOut()
        } catch (failure) {
            setError(failure.message)
        } finally {
            setSigningOut(false)
        }
    }

    if (!authenticated) return null

    return (
        <View style={styles.layout}>
            <Snow.View style={styles.header} focusKey="header">
                <Snow.View style={[screenStyle.row, styles.headerRow]}>
                    <Snow.View style={screenStyle.row}>
                        {links.map(({ title, path }, index) => (
                            <Snow.TextButton
                                key={path}
                                xx={index}
                                yy={0}
                                title={title}
                                short
                                focusStart={currentRoute.routePath === path}
                                selected={currentRoute.routePath === path}
                                onPress={navPush({ path })}
                            />
                        ))}
                        <Snow.TextButton
                            xx={links.length}
                            yy={0}
                            title="Sign Out"
                            short
                            disabled={signingOut}
                            onPress={disconnect}
                        />
                    </Snow.View>
                    <Text style={styles.status} accessibilityLiveRegion="polite">{connectionLabels[connectionStatus]}</Text>
                </Snow.View>
                {error ? <Text style={screenStyle.error} accessibilityRole="alert">{error}</Text> : null}
                {showBanner ? (
                    <Snow.TextButton
                        focusKey="active-call"
                        title={`Active call in ${activeRoom.room_id} (${activeRoom.participant_count}) · Tap to Join`}
                        style={[screenStyle.primary, styles.banner]}
                        onPress={navPush({ path: routes.call, params: { roomId: activeRoom.room_id, autoJoin: true } })}
                    />
                ) : null}
            </Snow.View>
            <CurrentPage />
        </View>
    )
}
