import { Icon } from '../shared/Icon'
import { EN, setLang } from './index'

/** Troca entre português e inglês. O nome do outro idioma fica escrito nele mesmo, para quem não lê o atual. */
export function LangButton() {
  return (
    <button className="tut-open" translate="no" lang={EN ? 'pt-BR' : 'en'} title={EN ? 'Usar o app em português' : 'Use the app in English'} onClick={() => setLang(EN ? 'pt' : 'en')}>
      <Icon name="globe" size={17} /> {EN ? 'Português' : 'English'}
    </button>
  )
}
