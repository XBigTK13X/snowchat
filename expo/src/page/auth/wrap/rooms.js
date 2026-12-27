import Common from '../../../common'
import { useChatContext } from '../../../chat-context'
import { screenStyle } from '../../../comp/screen-style'
import { routes } from '../../../routes'

const { React, ScrollView, Snow, Text } = Common
const presetRooms = ['family-room', 'living-room']

const styles = {
    scroll: { flex: 1 },
    sections: { gap: 16 },
    heading: { flex: 1, minWidth: 140, gap: 4 }
}

export default function RoomsPage() {
    const { navPush } = Common.useSnowContext()
    const { rooms } = useChatContext()
    const [customRoom, setCustomRoom] = React.useState('')
    const [error, setError] = React.useState('')

    const callRoute = (roomId, media) => ({
        path: routes.call,
        params: { roomId, autoJoin: true, ...media }
    })

    const startCall = initialVideo => {
        const roomId = Common.util.sanitizeRoomId(customRoom)
        if (!roomId) {
            setError('Enter a room name with 1–64 letters, numbers, hyphens, or underscores.')
            return
        }
        navPush({ ...callRoute(roomId, { initialAudio: true, initialVideo }), func: false })
    }

    return (
        <ScrollView style={styles.scroll} contentContainerStyle={screenStyle.form} keyboardShouldPersistTaps="handled">
            <Snow.View focusKey="rooms" style={styles.sections}>
                <Snow.Text style={screenStyle.title}>Rooms</Snow.Text>
                <Snow.Label>Active rooms</Snow.Label>
                {rooms.length === 0 ? <Text style={screenStyle.muted}>No active rooms.</Text> : null}
                {rooms.map(({ room_id: roomId, participant_count: count, participant_names: names }) => (
                    <Snow.View key={roomId} focusKey={`room-${roomId}`} style={[screenStyle.panel, screenStyle.row]}>
                        <Snow.View style={styles.heading}>
                            <Snow.Text style={screenStyle.label}>{roomId}</Snow.Text>
                            <Text style={screenStyle.muted}>
                                {names?.length ? names.join(', ') : `${count} ${count === 1 ? 'participant' : 'participants'}`}
                            </Text>
                        </Snow.View>
                        <Snow.TextButton title="Join" short onPress={navPush(callRoute(roomId))} />
                    </Snow.View>
                ))}
                <Snow.Label>Quick call</Snow.Label>
                <Snow.View style={screenStyle.row}>
                    {presetRooms.map((roomId, index) => (
                        <Snow.TextButton key={roomId} xx={index} yy={0} title={roomId} short onPress={navPush(callRoute(roomId))} />
                    ))}
                </Snow.View>
                <Snow.Label>Custom room name</Snow.Label>
                <Snow.Input
                    focusKey="custom-room"
                    value={customRoom}
                    onValueChange={value => {
                        setCustomRoom(value)
                        setError('')
                    }}
                />
                {error ? <Text style={screenStyle.error} accessibilityRole="alert">{error}</Text> : null}
                <Snow.View style={screenStyle.row}>
                    <Snow.TextButton xx={0} yy={0} title="Start Voice Call" short onPress={() => startCall(false)} />
                    <Snow.TextButton xx={1} yy={0} title="Start Video Call" short onPress={() => startCall(true)} />
                </Snow.View>
            </Snow.View>
        </ScrollView>
    )
}
