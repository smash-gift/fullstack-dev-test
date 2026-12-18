"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { LanguageId, OccasionId, RelationshipId } from "@/lib/options";

const STORAGE_KEY = "smash-ui-locale";
const DEFAULT_UI_LANGUAGE: LanguageId = "pt";

type Copy = {
  appTitle: string;
  appSubtitle: string;
  emptyHint: string;
  uiLanguage: string;
  messageLanguage: string;
  occasion: string;
  relationship: string;
  suggest: string;
  suggesting: string;
  suggestions: string;
  fallbackNotice: string;
  copy: string;
  copied: string;
  serviceError: string;
  rateLimit: string;
  actionError: string;
  signIn: string;
  signOut: string;
  authError: string;
  save: string;
  saving: string;
  saved: string;
  delete: string;
  deleting: string;
  loginToSave: string;
  savedTitle: string;
  savedEmpty: string;
  savedError: string;
  characters: string;
  occasions: Record<OccasionId, string>;
  relationships: Record<RelationshipId, string>;
  languages: Record<LanguageId, string>;
};

const copy: Record<LanguageId, Copy> = {
  pt: {
    appTitle: "Smash Mensagens",
    appSubtitle: "As palavras certas pro seu cartão-presente, em segundos.",
    emptyHint: "Escolha uma ocasião e uma relação para receber 3 ideias de cartão-presente.",
    uiLanguage: "Idioma do sistema",
    messageLanguage: "Idioma da mensagem",
    occasion: "Ocasião",
    relationship: "Relação",
    suggest: "Sugerir",
    suggesting: "Sugerindo…",
    suggestions: "Sugestões",
    fallbackNotice: "O gerador não respondeu. Estas três frases são um modelo pronto.",
    copy: "Copiar",
    copied: "Copiado!",
    serviceError: "Não consegui falar com o serviço de sugestões. Tente de novo.",
    rateLimit: "Muitas sugestões em pouco tempo. Espere alguns minutos e tente de novo.",
    actionError: "Não consegui salvar ou apagar. Tente de novo.",
    signIn: "Entrar com Google",
    signOut: "Sair",
    authError: "Não consegui entrar. Tente de novo.",
    save: "Salvar",
    saving: "Salvando…",
    saved: "Salva",
    delete: "Apagar",
    deleting: "Apagando…",
    loginToSave: "Entre com Google para salvar uma mensagem.",
    savedTitle: "Suas mensagens",
    savedEmpty: "Você ainda não salvou nenhuma.",
    savedError: "Não consegui carregar as mensagens salvas.",
    characters: "caracteres",
    occasions: {
      birthday: "Aniversário",
      christmas: "Natal",
      "new-year": "Ano-Novo",
      "mothers-day": "Dia das Mães",
      "fathers-day": "Dia dos Pais",
      valentines: "Dia dos Namorados",
      "childrens-day": "Dia das Crianças",
      wedding: "Casamento",
      anniversary: "Aniversário de casamento",
      graduation: "Formatura",
      "new-baby": "Nascimento",
      housewarming: "Casa nova",
      thanks: "Agradecimento",
    },
    relationships: {
      friend: "Amigo(a)",
      partner: "Namorado(a)",
      spouse: "Cônjuge",
      mother: "Mãe",
      father: "Pai",
      child: "Filho(a)",
      sibling: "Irmão(ã)",
      grandfather: "Avô",
      grandmother: "Avó",
      "uncle-aunt": "Tio(a)",
      cousin: "Primo(a)",
      "parent-in-law": "Sogro(a)",
      colleague: "Colega",
    },
    languages: { pt: "Português", en: "Inglês", es: "Espanhol" },
  },
  en: {
    appTitle: "Smash Messages",
    appSubtitle: "The right words for any gift card, in seconds.",
    emptyHint: "Pick an occasion and relationship to get 3 gift card ideas.",
    uiLanguage: "System language",
    messageLanguage: "Message language",
    occasion: "Occasion",
    relationship: "Relationship",
    suggest: "Suggest",
    suggesting: "Suggesting…",
    suggestions: "Suggestions",
    fallbackNotice: "The generator did not respond. These three lines are a ready-made template.",
    copy: "Copy",
    copied: "Copied!",
    serviceError: "I could not reach the suggestion service. Try again.",
    rateLimit: "Too many suggestions in a short time. Wait a few minutes and try again.",
    actionError: "I could not save or delete that. Try again.",
    signIn: "Sign in with Google",
    signOut: "Sign out",
    authError: "I could not sign you in. Try again.",
    save: "Save",
    saving: "Saving…",
    saved: "Saved",
    delete: "Delete",
    deleting: "Deleting…",
    loginToSave: "Sign in with Google to save a message.",
    savedTitle: "Your messages",
    savedEmpty: "You have not saved any yet.",
    savedError: "I could not load your saved messages.",
    characters: "characters",
    occasions: {
      birthday: "Birthday",
      christmas: "Christmas",
      "new-year": "New Year",
      "mothers-day": "Mother's Day",
      "fathers-day": "Father's Day",
      valentines: "Valentine's Day",
      "childrens-day": "Children's Day",
      wedding: "Wedding",
      anniversary: "Anniversary",
      graduation: "Graduation",
      "new-baby": "New baby",
      housewarming: "Housewarming",
      thanks: "Thank you",
    },
    relationships: {
      friend: "Friend",
      partner: "Partner",
      spouse: "Spouse",
      mother: "Mother",
      father: "Father",
      child: "Child",
      sibling: "Sibling",
      grandfather: "Grandfather",
      grandmother: "Grandmother",
      "uncle-aunt": "Uncle or aunt",
      cousin: "Cousin",
      "parent-in-law": "Parent-in-law",
      colleague: "Colleague",
    },
    languages: { pt: "Portuguese", en: "English", es: "Spanish" },
  },
  es: {
    appTitle: "Smash Mensajes",
    appSubtitle: "Las palabras perfectas para tu tarjeta regalo, en segundos.",
    emptyHint: "Elige una ocasión y una relación para recibir 3 ideas de tarjeta regalo.",
    uiLanguage: "Idioma del sistema",
    messageLanguage: "Idioma del mensaje",
    occasion: "Ocasión",
    relationship: "Relación",
    suggest: "Sugerir",
    suggesting: "Sugiriendo…",
    suggestions: "Sugerencias",
    fallbackNotice: "El generador no respondió. Estas tres frases son un modelo listo.",
    copy: "Copiar",
    copied: "¡Copiado!",
    serviceError: "No pude hablar con el servicio de sugerencias. Inténtalo de nuevo.",
    rateLimit: "Demasiadas sugerencias en poco tiempo. Espera unos minutos y vuelve a intentarlo.",
    actionError: "No pude guardar o borrar. Inténtalo de nuevo.",
    signIn: "Entrar con Google",
    signOut: "Salir",
    authError: "No pude iniciar sesión. Inténtalo de nuevo.",
    save: "Guardar",
    saving: "Guardando…",
    saved: "Guardada",
    delete: "Borrar",
    deleting: "Borrando…",
    loginToSave: "Entra con Google para guardar un mensaje.",
    savedTitle: "Tus mensajes",
    savedEmpty: "Todavía no guardaste ninguno.",
    savedError: "No pude cargar los mensajes guardados.",
    characters: "caracteres",
    occasions: {
      birthday: "Cumpleaños",
      christmas: "Navidad",
      "new-year": "Año Nuevo",
      "mothers-day": "Día de la Madre",
      "fathers-day": "Día del Padre",
      valentines: "San Valentín",
      "childrens-day": "Día del Niño",
      wedding: "Boda",
      anniversary: "Aniversario",
      graduation: "Graduación",
      "new-baby": "Nacimiento",
      housewarming: "Casa nueva",
      thanks: "Agradecimiento",
    },
    relationships: {
      friend: "Amigo(a)",
      partner: "Pareja",
      spouse: "Cónyuge",
      mother: "Madre",
      father: "Padre",
      child: "Hijo(a)",
      sibling: "Hermano(a)",
      grandfather: "Abuelo",
      grandmother: "Abuela",
      "uncle-aunt": "Tío(a)",
      cousin: "Primo(a)",
      "parent-in-law": "Suegro(a)",
      colleague: "Colega",
    },
    languages: { pt: "Portugués", en: "Inglés", es: "Español" },
  },
};

type I18nValue = {
  language: LanguageId;
  setLanguage: (language: LanguageId) => void;
  t: Copy;
};

const listeners = new Set<() => void>();

function readLanguage(): LanguageId {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "pt" || stored === "en" || stored === "es") return stored;
  return DEFAULT_UI_LANGUAGE;
}

function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function writeLanguage(language: LanguageId): void {
  window.localStorage.setItem(STORAGE_KEY, language);
  document.documentElement.lang = language === "pt" ? "pt-BR" : language;
  listeners.forEach((listener) => listener());
}

const I18nContext = createContext<I18nValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useSyncExternalStore(subscribeLanguage, readLanguage, (): LanguageId => DEFAULT_UI_LANGUAGE);

  useEffect(() => {
    document.documentElement.lang = language === "pt" ? "pt-BR" : language;
  }, [language]);

  const value = useMemo<I18nValue>(
    () => ({
      language,
      setLanguage: writeLanguage,
      t: copy[language],
    }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside LanguageProvider");
  return value;
}

