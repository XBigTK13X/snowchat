import Common from '../common'
import { useAppContext } from '../app-context'
import { useChatContext } from '../chat-context'
import ChatMessageList from './chat-message-list'
import { screenStyle } from './screen-style'

const { React, KeyboardAvoidingView, Platform, Snow, Text, TextInput } = Common

const styles = {
    panel: {
        flex: 1, minHeight: 0, paddingHorizontal: 12, paddingVertical: 10, gap: 8, backgroundColor: '#0A0A0A'
    },
    title: { fontSize: 18, fontWeight: '700', color: '#EBEBEB' },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    field: {
        flex: 1, minHeight: 44, maxHeight: 112, paddingHorizontal: 12, paddingVertical: 10,
        borderRadius: 8, borderWidth: 1, borderColor: '#536574', color: '#F1F5F9', backgroundColor: '#171717'
    }
}

export default function ChatPanel() {
    const { deviceId, connectionStatus } = useAppContext()
    const { messages, sendMessage } = useChatContext()
    const [draft, setDraft] = React.useState('')
    const [error, setError] = React.useState('')
    const connected = connectionStatus === 'connected'

    const send = () => {
        if (!draft.trim() || !connected) return
        if (sendMessage(draft)) {
            setDraft('')
            setError('')
        } else {
            setError('Message could not be sent. Try again when connected.')
        }
    }

    return (
        <KeyboardAvoidingView
            style={styles.panel}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <Snow.Text style={styles.title}>Chat</Snow.Text>
            <ChatMessageList messages={messages} deviceId={deviceId} />
            {error ? <Text style={screenStyle.error} accessibilityRole="alert">{error}</Text> : null}
            <Snow.View style={styles.composer} focusKey="chat-composer">
                <TextInput
                    style={styles.field}
                    accessibilityLabel="Message"
                    placeholder="Write a message"
                    placeholderTextColor="#94A3B8"
                    value={draft}
                    onChangeText={setDraft}
                    maxLength={4000}
                    multiline
                    returnKeyType="send"
                    submitBehavior="submit"
                    onSubmitEditing={send}
                />
                <Snow.TextButton
                    focusKey="send"
                    title="Send"
                    style={screenStyle.primary}
                    disabled={!connected || !draft.trim()}
                    onPress={send}
                />
            </Snow.View>
        </KeyboardAvoidingView>
    )
}
