import Common from '../common'
import { useAppContext } from '../app-context'
import { screenStyle } from '../comp/screen-style'
import { routes } from '../routes'
import { config } from '../settings'

const { React, ScrollView, Text, Snow } = Common
const serverPresets = [
    { name: 'Beast', url: config.beastWebApiUrl },
    { name: 'Vondoom', url: config.vondoomWebApiUrl }
]

const styles = {
    scroll: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'center' }
}

export default function SignInPage() {
    const { navPush } = Common.useSnowContext()
    const { webApiUrl, displayName, pendingDeepLink, completeSignIn } = useAppContext()
    const [name, setName] = React.useState(displayName)
    const [serverUrl, setServerUrl] = React.useState(webApiUrl ?? '')
    const [error, setError] = React.useState('')
    const [saving, setSaving] = React.useState(false)
    const authenticated = Boolean(webApiUrl && displayName)
    const navPushRef = React.useRef(navPush)
    navPushRef.current = navPush
    const navigatedRef = React.useRef(false)

    React.useEffect(() => {
        if (!authenticated) {
            navigatedRef.current = false
            return
        }
        if (!pendingDeepLink && !navigatedRef.current) {
            navigatedRef.current = true
            navPushRef.current({ path: routes.chat, func: false })
        }
    }, [authenticated, pendingDeepLink])

    const connect = async () => {
        if (saving) return
        setError('')
        setSaving(true)
        try {
            await completeSignIn({ webApiUrl: serverUrl, displayName: name })
        } catch (failure) {
            setError(failure.message)
        } finally {
            setSaving(false)
        }
    }

    if (authenticated) return null

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Snow.View style={screenStyle.form} focusKey="sign-in">
                <Snow.Text style={screenStyle.title}>Sign in to Snowchat</Snow.Text>
                <Snow.Label>Display name</Snow.Label>
                <Snow.Input focusKey="sign-in-name" value={name} onValueChange={setName} />
                <Snow.View style={screenStyle.row}>
                    {serverPresets.map(({ name: presetName, url }, index) => (
                        <Snow.TextButton
                            key={url}
                            xx={index}
                            yy={0}
                            focusKey={presetName}
                            title={presetName}
                            selected={serverUrl === url}
                            onPress={() => setServerUrl(url)}
                        />
                    ))}
                </Snow.View>
                <Snow.Label>Server URL</Snow.Label>
                <Snow.Input focusKey="sign-in-server" value={serverUrl} onValueChange={setServerUrl} />
                {error ? <Text style={screenStyle.error} accessibilityRole="alert">{error}</Text> : null}
                <Snow.TextButton
                    focusKey="connect"
                    title={saving ? 'Connecting...' : 'Connect'}
                    style={screenStyle.primary}
                    disabled={saving}
                    onPress={connect}
                />
            </Snow.View>
        </ScrollView>
    )
}
