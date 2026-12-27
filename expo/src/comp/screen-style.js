export const screenStyle = {
    screen: {
        flex: 1, minHeight: 0, width: '100%', maxWidth: 1080, alignSelf: 'center',
        paddingHorizontal: 16, paddingVertical: 14, gap: 12
    },
    form: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, gap: 16 },
    panel: { backgroundColor: '#171717', borderRadius: 12, padding: 14, gap: 8 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    title: { fontSize: 24, fontWeight: '700', color: '#EBEBEB' },
    label: { fontSize: 16, fontWeight: '600', color: '#EBEBEB' },
    muted: { color: '#B5C2CB', fontSize: 14 },
    error: { color: '#FDA4AF', fontSize: 14 },
    primary: { backgroundColor: '#0369A1' },
    danger: { backgroundColor: '#9F1239' }
}

export const connectionLabels = {
    connected: 'Connected',
    connecting: 'Connecting...',
    reconnecting: 'Reconnecting...',
    disconnected: 'Offline'
}
