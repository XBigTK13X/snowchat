import React from 'react'
import { Text, View } from 'react-native'

const styles = {
    container: { flex: 1, padding: 24, backgroundColor: '#000000' },
    title: { color: '#0EA5E9', fontSize: 24 }
}

export default function OptionsPage() {
    return <View style={styles.container}><Text style={styles.title}>Options</Text></View>
}
