import { defineTranslations, useTranslation } from '@getpaseo/plugin/client'
import { MESSAGES, pickLanguage } from '../shared/i18n'
import { de, en, es, fr, ja, ko, ptBR, zhCN, zhTW } from './locales'

// The plugin's own words; everything else on screen is the mod's own table, in the app's language.
export const messages = defineTranslations({ resources: { en, ko, ja, 'zh-CN': zhCN, 'zh-TW': zhTW, es, 'pt-BR': ptBR, de, fr } })

// The mod's words in the app's language, beside this plugin's own.
export const useMessages = () => {
  const { locale, t } = useTranslation(messages)
  return { m: MESSAGES[pickLanguage(undefined, undefined, locale)], t }
}
