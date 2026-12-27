import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDeepLink } from '../deep-link.js'

test('accepts canonical, companion-wrapped, and package-name URLs with or without room segment', () => {
    for (const scheme of ['snowchat', 'deep-link://snowchat', 'com.simplepathstudios.snowchat']) {
        assert.deepEqual(parseDeepLink(`${scheme}://join`), {
            initialAudio: undefined,
            initialVideo: undefined
        })
        assert.deepEqual(parseDeepLink(`${scheme}://join/Family-room_1`), {
            initialAudio: undefined,
            initialVideo: undefined
        })
    }
})

test('parses media flags and leaves omitted flags for client defaults', () => {
    assert.deepEqual(parseDeepLink('snowchat://join?audio=1&video=0'), {
        initialAudio: true,
        initialVideo: false
    })
    assert.deepEqual(parseDeepLink('snowchat://join/family?video=1&source=companion'), {
        initialAudio: undefined,
        initialVideo: true
    })
    assert.equal(parseDeepLink('snowchat://join?audio=0').initialAudio, false)
})

test('rejects empty, malformed, and unsupported links', () => {
    for (const value of [
        null, undefined, 42, '', ' ', 'join', 'https://join',
        'snowchat://room/family', 'snowchat://join/', 'snowchat://join/family/extra',
        'snowchat://join#fragment', 'snowchat://join:443',
        'snowchat://user@join', 'snowchat://join/%ZZ',
        'snowchat://join?audio=on', 'snowchat://join?video=%',
        'snowchat://join?audio=0&audio=1', 'deep-link://deep-link://snowchat://join'
    ]) {
        assert.equal(parseDeepLink(value), null, String(value))
    }
})
