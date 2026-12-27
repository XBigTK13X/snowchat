const maxChatMessages = 250

function hasMessageId(message) {
    return typeof message?.id === 'string' && message.id.length > 0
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
        case 'welcome':
            return {
                messages: mergeChatHistory(state.messages, event.history),
                rooms: Array.isArray(event.rooms) ? event.rooms : state.rooms
            }
        case 'chat_history':
            return { ...state, messages: mergeChatHistory(state.messages, event.messages) }
        case 'chat_message': {
            const messages = appendChatMessage(state.messages, event.message)
            return messages === state.messages ? state : { ...state, messages }
        }
        case 'rooms_update':
            return Array.isArray(event.rooms) ? { ...state, rooms: event.rooms } : state
        default:
            return state
    }
}
