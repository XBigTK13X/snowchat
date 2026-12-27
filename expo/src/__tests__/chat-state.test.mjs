import test from 'node:test'
import assert from 'node:assert/strict'
import { appendChatMessage, mergeChatHistory, reduceChatState } from '../chat-state.js'

function chatMessage(id, second) {
    return { id, timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString() }
}

test('merges overlapping history with live messages in chronological order', () => {
    const oldest = chatMessage('oldest', 1)
    const middle = chatMessage('middle', 2)
    const newest = chatMessage('newest', 3)
    const messages = [oldest, newest]

    assert.deepEqual(mergeChatHistory(messages, [middle, { ...newest, text: 'duplicate' }, null]), [
        oldest, middle, newest
    ])
    assert.deepEqual(messages, [oldest, newest])
})

test('appends a live message without mutating history and ignores duplicate or missing IDs', () => {
    const messages = [chatMessage('first', 1)]
    const next = chatMessage('next', 2)
    assert.deepEqual(appendChatMessage(messages, next), [...messages, next])
    assert.equal(messages.length, 1)
    assert.strictEqual(appendChatMessage(messages, chatMessage('first', 3)), messages)
    assert.strictEqual(appendChatMessage(messages, { text: 'No ID' }), messages)
})

test('caps merged history and live messages at the last 250 records', () => {
    const history = Array.from({ length: 251 }, (unused, index) => chatMessage(String(index), index))
    const messages = mergeChatHistory([], history)
    assert.deepEqual(messages, history.slice(1))

    const newest = chatMessage('newest', 251)
    assert.deepEqual(appendChatMessage(messages, newest), [...history.slice(2), newest])
})

test('reduces welcome, history, live messages, and room updates', () => {
    const first = chatMessage('first', 1)
    const next = chatMessage('next', 2)
    const live = chatMessage('live', 3)
    const rooms = [{ room_id: 'family', participant_count: 1 }]
    const welcome = reduceChatState({ messages: [], rooms: [] }, { type: 'welcome', history: [next], rooms })
    assert.deepEqual(welcome, { messages: [next], rooms })

    const history = reduceChatState(welcome, { type: 'chat_history', messages: [first, next] })
    const updated = reduceChatState(history, { type: 'chat_message', message: live })
    assert.deepEqual(updated, { messages: [first, next, live], rooms })
    assert.strictEqual(reduceChatState(updated, { type: 'chat_message', message: live }), updated)
    assert.deepEqual(reduceChatState(updated, { type: 'rooms_update', rooms: [] }), {
        messages: [first, next, live],
        rooms: []
    })
})
