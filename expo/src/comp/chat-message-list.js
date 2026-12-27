import Common from '../common'
import { screenStyle } from './screen-style'

const { React, FlatList, Text, View, util } = Common

const styles = {
    list: { flex: 1 },
    content: { flexGrow: 1, justifyContent: 'flex-end', paddingBottom: 8, gap: 8 },
    empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    bubble: { alignSelf: 'flex-start', maxWidth: '86%', backgroundColor: '#1C242C', borderRadius: 12, padding: 10, gap: 4 },
    own: { alignSelf: 'flex-end', backgroundColor: '#073C56' },
    header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
    name: { color: '#BAE6FD', fontWeight: '700', flexShrink: 1 },
    time: { color: '#C5D2DD', fontSize: 12 },
    message: { color: '#F1F5F9', fontSize: 16 }
}

export default function ChatMessageList({ messages, deviceId }) {
    const listRef = React.useRef(null)
    const latestId = messages.at(-1)?.id

    const scrollToLatest = () => {
        if (latestId) listRef.current?.scrollToEnd({ animated: false })
    }

    React.useEffect(() => {
        if (!latestId) return
        const frame = requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }))
        return () => cancelAnimationFrame(frame)
    }, [latestId])

    return (
        <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={message => message.id}
            style={styles.list}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            onLayout={scrollToLatest}
            onContentSizeChange={scrollToLatest}
            ListEmptyComponent={
                <View style={styles.empty}>
                    <Text style={screenStyle.muted}>No messages yet.</Text>
                </View>
            }
            renderItem={({ item }) => {
                const own = item.sender_id === deviceId
                return (
                    <View style={[styles.bubble, own && styles.own]}>
                        <View style={styles.header}>
                            <Text style={styles.name}>{own ? `${item.sender_name} (you)` : item.sender_name}</Text>
                            <Text style={styles.time}>{util.formatMessageTime(item.timestamp)}</Text>
                        </View>
                        <Text style={styles.message} selectable>{item.text}</Text>
                    </View>
                )
            }}
        />
    )
}
