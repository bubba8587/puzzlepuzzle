// dte:B7 browserOnly
import './theme/style.css'
import { Game } from './ui/game'

const game = new Game(document.getElementById('app')!)
if (import.meta.env.DEV || location.hash === '#debug') Object.assign(window, { game })
