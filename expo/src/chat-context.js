import React from 'react'
import { useAppContext } from './app-context.js'
import { reduceChatState } from './chat-state.js'

export { appendChatMessage, mergeChatHistory, reduceChatState } from './chat-state.js'

const ChatContext = React.createContext(null)
const emptyChat = { messages: [], rooms: [] }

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
            setSnapshot(previous => previous?.client === wsClient && previous.state.rooms.length
                ? { client: wsClient, state: { ...previous.state, rooms: emptyChat.rooms } }
                : previous)
        })

        return () => {
            unsubscribe()
            unsubscribeStatus()
        }
    }, [wsClient])

    const { messages, rooms } = snapshot?.client === wsClient ? snapshot.state : emptyChat

    const sendMessage = text => {
        const trimmed = typeof text === 'string' ? text.trim() : ''
        if (!trimmed) return false
        return wsClient?.send({ type: 'chat_send', text: trimmed }) ?? false
    }

    const requestHistory = limit => wsClient?.send({ type: 'chat_history', limit }) ?? false

    const value = {
        messages,
        rooms: connectionStatus === 'connected' ? rooms : emptyChat.rooms,
        sendMessage,
        requestHistory
    }

    return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}
