import Common from '../../../common'
import { useAppContext } from '../../../app-context'
import { connectionLabels, screenStyle } from '../../../comp/screen-style'
import { config } from '../../../settings'

const { React, ScrollView, Snow, Text } = Common

const styles = {
    scroll: { flex: 1 },
    sections: { gap: 16 },
    feedback: { color: '#BAE6FD' }
}

export default function OptionsPage() {
    const { webApiUrl, displayName, deviceId, connectionStatus, clientOptions, setClientOptions, completeSignIn, signOut } = useAppContext()
    const [name, setName] = React.useState(displayName)
    const [serverUrl, setServerUrl] = React.useState(webApiUrl)
    const [defaultVideo, setDefaultVideo] = React.useState(clientOptions.defaultVideo)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState('')
    const [saved, setSaved] = React.useState(false)

    const save = async disconnect => {
        if (busy) return
        setBusy(true)
        setError('')
        setSaved(false)
        try {
            if (disconnect) {
                await signOut()
            } else {
                if (name !== displayName || serverUrl !== webApiUrl) {
                    await completeSignIn({ displayName: name, webApiUrl: serverUrl })
                }
                if (defaultVideo !== clientOptions.defaultVideo) {
                    await setClientOptions({ defaultVideo })
                }
                setSaved(true)
            }
        } catch (failure) {
            setError(failure.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={screenStyle.form} keyboardShouldPersistTaps="handled">
            <Snow.View style={styles.sections} focusKey="options">
                <Snow.Text style={screenStyle.title}>Options</Snow.Text>
                <Snow.Label>Display name</Snow.Label>
                <Snow.Input focusKey="options-name" value={name} onValueChange={setName} />
                <Snow.Label>Server URL</Snow.Label>
                <Snow.Input focusKey="options-server" value={serverUrl} onValueChange={setServerUrl} />
                <Snow.TextButton
                    focusKey="camera-default"
                    title={defaultVideo ? 'Join with camera on' : 'Join with camera off'}
                    selected={defaultVideo}
                    disabled={busy}
                    onPress={() => setDefaultVideo(previous => !previous)}
                />
                <Snow.TextButton title="Save Changes" style={screenStyle.primary} disabled={busy} onPress={() => save(false)} />
                {error ? <Text accessibilityRole="alert" style={screenStyle.error}>{error}</Text> : null}
                {saved ? <Text accessibilityLiveRegion="polite" style={styles.feedback}>Changes saved.</Text> : null}
                <Snow.View style={screenStyle.panel}>
                    <Text style={screenStyle.muted} selectable>Device ID {deviceId}</Text>
                    <Text style={screenStyle.muted}>Connection {connectionLabels[connectionStatus]}</Text>
                    <Text style={screenStyle.muted}>Version {config.clientVersion}</Text>
                </Snow.View>
                <Snow.TextButton title="Sign Out" disabled={busy} onPress={() => save(true)} />
            </Snow.View>
        </ScrollView>
    )
}
