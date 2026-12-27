import React from 'react'
import { useAppContext } from './app-context.js'
import { emptyRoom, reduceChatState } from './chat-state.js'

export { appendChatMessage, emptyRoom, mergeChatHistory, reduceChatState } from './chat-state.js'

const ChatContext = React.createContext(null)
const emptyChat = { messages: [], room: emptyRoom }

export function useChatContext() {
    const value = React.useContext(ChatContext)
    if (!value) throw new Error('useChatContext must be used within ChatContextProvider')
    return value
}

export function ChatContextProvider({ children }) {
    const { wsClient, connectionStatus } = useAppContext()
    const [snapshot, setSnapshot] = React.useState(null)

    React.useEffect(() => {
        if (!wsClient) return

        const unsubscribe = wsClient.subscribe(event => {
            setSnapshot(previous => {
                const state = previous?.client === wsClient ? previous.state : emptyChat
                const next = reduceChatState(state, event)
                return next === state ? previous : { client: wsClient, state: next }
            })
        })
        const unsubscribeStatus = wsClient.subscribeStatus(status => {
            if (status === 'connected') return
            setSnapshot(previous => previous?.client === wsClient && previous.state.room.participant_count
                ? { client: wsClient, state: { ...previous.state, room: emptyRoom } }
                : previous)
        })

        return () => {
            unsubscribe()
            unsubscribeStatus()
        }
    }, [wsClient])

    const { messages, room } = snapshot?.client === wsClient ? snapshot.state : emptyChat

    const sendMessage = text => {
        const trimmed = typeof text === 'string' ? text.trim() : ''
        if (!trimmed) return false
        return wsClient?.send({ type: 'chat_send', text: trimmed }) ?? false
    }

    const requestHistory = limit => wsClient?.send({ type: 'chat_history', limit }) ?? false

    const value = {
        messages,
        room: connectionStatus === 'connected' ? room : emptyRoom,
        sendMessage,
        requestHistory
    }

    return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}
