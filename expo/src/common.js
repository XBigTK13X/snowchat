import React from 'react'
import { Platform, Text, View } from 'react-native'
import Snow, { useSnowContext } from '@snowsuite/expo-snowui'
import util from './util'

export default { React, Platform, Text, View, Snow, useSnowContext, util, isAndroid: Platform.OS === 'android', isTV: Platform.isTV, isWeb: Platform.OS === 'web' }
