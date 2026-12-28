import Common from '../common'
import { useAppContext } from '../app-context'
import { useCallContext } from '../call-context'
import ChatPanel from '../comp/chat-panel'
import { connectionLabels, screenStyle } from '../comp/screen-style'

const { React, Snow, Text, View, useWindowDimensions } = Common

const styles = {
    layout: { flex: 1, width: '100%', minHeight: 0, backgroundColor: '#000000' },
    header: { borderBottomWidth: 1, borderBottomColor: '#323232', paddingHorizontal: 10, paddingVertical: 6, gap: 8 },
    headerRow: { justifyContent: 'space-between' },
    statusGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    status: { color: '#E0F2FE', backgroundColor: '#164E63', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
    nameEditor: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    workspaceLandscape: { flex: 1, minHeight: 0, flexDirection: 'row' },
    workspacePortrait: { flex: 1, minHeight: 0, flexDirection: 'column' },
    videoPane: { flex: 1, minHeight: 0, minWidth: 0 },
    chatPaneLandscape: {
        width: '35%', minWidth: 260, maxWidth: 420, minHeight: 0,
        borderLeftWidth: 1, borderLeftColor: '#323232'
    },
    chatPanePortrait: {
        flex: 1, minHeight: 0, borderTopWidth: 1, borderTopColor: '#323232'
    },
    hidden: { display: 'none' }
}

export default function AppShell() {
    const { CurrentPage, SnowStyle } = Common.useSnowContext()
    const {
        displayName,
        updateDisplayName,
        discoveryStatus,
        retryDiscovery,
        connectionStatus
    } = useAppContext()
    const { isFullscreen } = useCallContext()
    const { width, height } = useWindowDimensions()
    const [chatOpen, setChatOpen] = React.useState(false)
    const [editingName, setEditingName] = React.useState(false)
    const [nameDraft, setNameDraft] = React.useState(displayName)
    const [nameError, setNameError] = React.useState('')
    const [savingName, setSavingName] = React.useState(false)

    React.useEffect(() => {
        if (!editingName) setNameDraft(displayName)
    }, [displayName, editingName])

    const startEditing = () => {
        setNameDraft(displayName)
        setNameError('')
        setEditingName(true)
    }

    const cancelEditing = () => {
        setNameDraft(displayName)
        setNameError('')
        setEditingName(false)
    }

    const saveName = async submittedValue => {
        if (savingName) return
        const candidate = typeof submittedValue === 'string' ? submittedValue : nameDraft
        setNameError('')
        setSavingName(true)
        try {
            await updateDisplayName(candidate)
            setEditingName(false)
        } catch (failure) {
            setNameError(failure.message)
        } finally {
            setSavingName(false)
        }
    }

    let statusLabel = connectionLabels[connectionStatus]
    if (discoveryStatus === 'searching') statusLabel = 'Finding server...'
    else if (discoveryStatus === 'not_found') statusLabel = 'No server found'

    const safeAreaPadding = Number(SnowStyle?.component?.safeArea?.padding ?? 0)
    const contentHeight = Math.max(240, height - safeAreaPadding * 2)
    const isLandscape = width >= height

    return (
        <View style={[styles.layout, { height: contentHeight }]}>
            {isFullscreen ? null : (
                <Snow.View style={styles.header} focusKey="header">
                    <Snow.View style={[screenStyle.row, styles.headerRow]}>
                        <Snow.View style={screenStyle.row}>
                            <Snow.TextButton
                                xx={0}
                                yy={0}
                                title="Chat"
                                short
                                selected={chatOpen}
                                onPress={() => setChatOpen(open => !open)}
                            />
                            <Snow.TextButton
                                xx={1}
                                yy={0}
                                title={displayName}
                                short
                                selected={editingName}
                                onPress={() => (editingName ? cancelEditing() : startEditing())}
                            />
                        </Snow.View>
                        <View style={styles.statusGroup}>
                            {discoveryStatus === 'not_found' ? (
                                <Snow.TextButton title="Retry" short onPress={retryDiscovery} />
                            ) : null}
                            <Text style={styles.status} accessibilityLiveRegion="polite">{statusLabel}</Text>
                        </View>
                    </Snow.View>
                    {editingName ? (
                        <Snow.View style={styles.nameEditor} focusKey="name-editor">
                            <Snow.Input
                                focusKey="display-name-input"
                                short
                                value={nameDraft}
                                onValueChange={setNameDraft}
                                onSubmit={saveName}
                            />
                            <Snow.TextButton
                                focusKey="save-name"
                                title={savingName ? 'Saving...' : 'Save Name'}
                                short
                                style={screenStyle.primary}
                                disabled={savingName}
                                onPress={() => saveName(nameDraft)}
                            />
                            <Snow.TextButton
                                focusKey="cancel-name"
                                title="Cancel"
                                short
                                disabled={savingName}
                                onPress={cancelEditing}
                            />
                        </Snow.View>
                    ) : null}
                    {nameError ? <Text style={screenStyle.error} accessibilityRole="alert">{nameError}</Text> : null}
                </Snow.View>
            )}
            <View style={isLandscape ? styles.workspaceLandscape : styles.workspacePortrait}>
                <View style={styles.videoPane}>
                    <CurrentPage />
                </View>
                {chatOpen ? (
                    <View style={[isLandscape ? styles.chatPaneLandscape : styles.chatPanePortrait, isFullscreen ? styles.hidden : null]}>
                        <ChatPanel />
                    </View>
                ) : null}
            </View>
        </View>
    )
}
