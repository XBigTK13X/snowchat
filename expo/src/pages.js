import { routes } from './routes'
import SignInPage from './page/sign-in'
import ChatPage from './page/auth/wrap/chat'
import RoomsPage from './page/auth/wrap/rooms'
import CallPage from './page/auth/wrap/call'
import OptionsPage from './page/auth/wrap/options'

export const pages = {
    [routes.signIn]: SignInPage,
    [routes.chat]: ChatPage,
    [routes.rooms]: RoomsPage,
    [routes.call]: CallPage,
    [routes.options]: OptionsPage
}
