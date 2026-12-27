import React from 'react'
import Snow from '@snowsuite/expo-snowui'

export default function AuthPageLoader() {
    const { CurrentPage } = Snow.useSnowContext()
    return <CurrentPage />
}
