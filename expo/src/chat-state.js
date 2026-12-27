const maxChatMessages = 250
export const emptyRoom = { participant_count: 0, participant_names: [] }

function hasMessageId(message) {
    return typeof message?.id === 'string' && message.id.length > 0
}

function normalizeRoom(room) {
    if (!room || typeof room !== 'object') return null
    const participantCount = typeof room.participant_count === 'number' ? room.participant_count : 0
    const participantNames = Array.isArray(room.participant_names) ? room.participant_names : []
    return { participant_count: participantCount, participant_names: participantNames }
}

export function mergeChatHistory(messages, history, limit = maxChatMessages) {
    if (!Array.isArray(history)) return messages

    const byId = new Map()
    for (const message of [...history, ...messages]) {
        if (hasMessageId(message)) byId.set(message.id, message)
    }

    return [...byId.values()]
        .sort((first, second) => (Date.parse(first.timestamp) || 0) - (Date.parse(second.timestamp) || 0))
        .slice(Math.max(0, byId.size - limit))
}

export function appendChatMessage(messages, message, limit = maxChatMessages) {
    if (!hasMessageId(message) || messages.some(existing => existing.id === message.id)) return messages
    return [...messages, message].slice(Math.max(0, messages.length + 1 - limit))
}

export function reduceChatState(state, event) {
    switch (event.type) {
        case 'welcome': {
            const room = normalizeRoom(event.room)
            return {
                messages: mergeChatHistory(state.messages, event.history),
                room: room ?? state.room
            }
        }
        case 'chat_history':
            return { ...state, messages: mergeChatHistory(state.messages, event.messages) }
        case 'chat_message': {
            const messages = appendChatMessage(state.messages, event.message)
            return messages === state.messages ? state : { ...state, messages }
        }
        case 'room_update': {
            const room = normalizeRoom(event.room)
            return room ? { ...state, room } : state
        }
        default:
            return state
    }
}
