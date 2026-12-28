import React from 'react'
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native'
import Snow, { useSnowContext } from '@snowsuite/expo-snowui'
import util from './util'

export default {
    React, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions,
    Snow, useSnowContext, util, isAndroid: Platform.OS === 'android', isTV: Platform.isTV, isWeb: Platform.OS === 'web'
}
