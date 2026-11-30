import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react"
import {
  getLocale,
  type Locale,
  locales,
  setLocale as setParaglideLocale,
} from "@/paraglide/runtime"

type LanguageProviderProps = {
  children: React.ReactNode
  onLocaleChange?: (locale: Locale) => void
}

type LanguageProviderState = {
  locale: Locale
  locales: readonly Locale[]
  setLocale: (locale: Locale) => void
}

const initialState: LanguageProviderState = {
  locale: "en",
  locales,
  setLocale: () => null,
}

const LanguageProviderContext =
  createContext<LanguageProviderState>(initialState)

export function LanguageProvider({
  children,
  onLocaleChange,
}: LanguageProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => getLocale())

  useEffect(() => {
    window.document.documentElement.lang = locale
  }, [locale])

  const setLocale = useCallback(
    (newLocale: Locale) => {
      if (newLocale === locale) return
      setParaglideLocale(newLocale, { reload: false })
      setLocaleState(newLocale)
      onLocaleChange?.(newLocale)
    },
    [locale, onLocaleChange],
  )

  return (
    <LanguageProviderContext.Provider value={{ locale, locales, setLocale }}>
      <Fragment key={locale}>{children}</Fragment>
    </LanguageProviderContext.Provider>
  )
}

export const useLanguage = () => {
  const context = useContext(LanguageProviderContext)

  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider")
  }

  return context
}
