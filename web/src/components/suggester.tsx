"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useSavedMessages } from "@/hooks/use-saved-messages";
import { useI18n } from "@/lib/i18n";
import { deleteMessage, saveMessage } from "@/lib/messages";
import { liftCard, reveal } from "@/lib/motion";
import {
  LANGUAGE_IDS,
  MAX_MESSAGE_LENGTH,
  OCCASION_IDS,
  RELATIONSHIP_IDS,
  type LanguageId,
  type OccasionId,
  type RelationshipId,
} from "@/lib/options";
import { requestSuggestions } from "@/lib/suggest-client";

export function Suggester() {
  const { t, language, setLanguage, uiLanguageLabel } = useI18n();
  const auth = useAuth();
  const saved = useSavedMessages(auth.user?.uid ?? null);
  const [occasion, setOccasion] = useState<OccasionId>("birthday");
  const [relationship, setRelationship] = useState<RelationshipId>("friend");
  const [messageLanguage, setMessageLanguage] = useState<LanguageId>("en");
  const [drafts, setDrafts] = useState<string[]>([]);
  const [source, setSource] = useState<"llm" | "fallback" | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState(false);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndexes, setSavedIndexes] = useState<number[]>([]);
  const [saveError, setSaveError] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [motionTick, setMotionTick] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  async function onSuggest(event: FormEvent) {
    event.preventDefault();
    setSuggesting(true);
    setSuggestError(false);
    setSaveError(false);
    try {
      const result = await requestSuggestions({ occasion, relationship, language: messageLanguage });
      setDrafts([...result.suggestions]);
      setSource(result.source);
      setSavedIndexes([]);
      setMotionTick((tick) => tick + 1);
    } catch {
      setSuggestError(true);
    } finally {
      setSuggesting(false);
    }
  }

  function updateDraft(index: number, value: string) {
    setDrafts((current) => current.map((line, lineIndex) => (lineIndex === index ? value : line)));
    setSavedIndexes((current) => current.filter((savedIndex) => savedIndex !== index));
  }

  async function onSave(index: number) {
    const text = drafts[index]?.trim() ?? "";
    if (!auth.user || text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return;
    setSavingIndex(index);
    setSaveError(false);
    try {
      await saveMessage({ uid: auth.user.uid, text, occasion, relationship });
      setSavedIndexes((current) => (current.includes(index) ? current : [...current, index]));
    } catch {
      setSaveError(true);
    } finally {
      setSavingIndex(null);
    }
  }

  async function onDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteMessage(id);
    } catch {
      setSaveError(true);
    } finally {
      setDeletingId(null);
    }
  }

  const dateLocale = language === "pt" ? "pt-BR" : language;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return reveal(root, "[data-motion=enter]");
  }, []);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || motionTick === 0) return;
    return reveal(sheet, "[data-motion=note]");
  }, [motionTick]);

  return (
    <div ref={rootRef} className="flex min-w-0 flex-1 flex-col">
      <LanguageCorner
        language={language}
        label={t.uiLanguage}
        onChange={setLanguage}
        options={LANGUAGE_IDS.map((id) => ({ value: id, label: uiLanguageLabel(id) }))}
      />
      <header data-motion="enter" className="sticky top-0 z-30 border-b border-border bg-background">
        <div className={`${headerShell} flex flex-col gap-3 py-3 tablet:flex-row tablet:items-center tablet:justify-between`}>
          <p className="font-heading text-xl font-bold tracking-tight text-primary">Smash</p>
          <div className="grid w-full min-w-0 gap-2 tablet:w-56">
          {auth.user ? (
            <div className="grid min-w-0 gap-1">
              <p className="truncate text-sm text-muted-foreground">{auth.user.email ?? auth.user.uid}</p>
              <Button type="button" variant="outline" className="h-11 w-full" onClick={() => void auth.signOut()}>
                {t.signOut}
              </Button>
            </div>
          ) : (
            <Button type="button" className="h-11 w-full" onClick={() => void auth.signIn()} disabled={!auth.ready}>
              {t.signIn}
            </Button>
          )}
        </div>
        </div>
      </header>

      <main className={`${shell} flex flex-1 flex-col gap-6 py-6 tablet:gap-8 tablet:py-8`}>
      <section
        data-motion="enter"
        className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#290e43_0%,#6a23a9_100%)] px-5 py-7 text-primary-foreground shadow-[0_4px_12px_#6d699929] tablet:px-8 tablet:py-10"
      >
        <h1 className="max-w-full font-heading text-3xl font-bold leading-tight tracking-tight tablet:text-4xl">
          {t.appTitle}
        </h1>
        <p className="mt-2 max-w-prose text-base leading-snug text-primary-foreground/80">{t.appSubtitle}</p>
      </section>

      {auth.error ? <Notice tone="error">{t.authError}</Notice> : null}
      {suggestError ? <Notice tone="error">{t.serviceError}</Notice> : null}
      {source === "fallback" && drafts.length === 3 ? <Notice tone="info">{t.fallbackNotice}</Notice> : null}
      {saveError ? <Notice tone="error">{t.actionError}</Notice> : null}

      <div className="flex w-full min-w-0 flex-col items-start gap-6 tablet:flex-row tablet:gap-8">
        <Card data-motion="enter" className={`${panel} w-full tablet:sticky tablet:top-28 tablet:w-[16.5rem] tablet:shrink-0`}>
          <form onSubmit={(event) => void onSuggest(event)}>
            <CardContent className="grid gap-4">
              <Choice
                id="occasion"
                label={t.occasion}
                value={occasion}
                onChange={setOccasion}
                options={OCCASION_IDS.map((id) => ({ value: id, label: t.occasions[id] }))}
              />
              <Choice
                id="relationship"
                label={t.relationship}
                value={relationship}
                onChange={setRelationship}
                options={RELATIONSHIP_IDS.map((id) => ({ value: id, label: t.relationships[id] }))}
              />
              <Choice
                id="message-language"
                label={t.messageLanguage}
                value={messageLanguage}
                onChange={setMessageLanguage}
                options={LANGUAGE_IDS.map((id) => ({ value: id, label: t.languages[id] }))}
              />
            </CardContent>
            <CardFooter>
              <Button type="submit" className="h-11 w-full" disabled={suggesting} aria-busy={suggesting}>
                {suggesting ? t.suggesting : t.suggest}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {drafts.length === 0 ? (
          <Card className={`${panel} hidden w-full tablet:flex tablet:w-auto tablet:flex-1`}>
            <CardContent>
              <p className="max-w-[28ch] font-heading text-2xl leading-snug font-medium text-primary">{t.appSubtitle}</p>
            </CardContent>
          </Card>
        ) : (
          <div ref={sheetRef} className="grid min-w-0 w-full grid-cols-1 gap-4 tablet:w-auto tablet:flex-1 desktop:grid-cols-3" aria-live="polite">
            {drafts.map((draft, index) => {
              const text = draft.trim();
              const canSave =
                Boolean(auth.user) && text.length > 0 && text.length <= MAX_MESSAGE_LENGTH && savingIndex !== index;
              return (
                <Card
                  key={index}
                  data-motion="note"
                  className={`${panel} w-full`}
                  onPointerEnter={onNoteEnter}
                  onPointerLeave={onNoteLeave}
                >
                  <CardContent className="grid gap-3">
                    <label htmlFor={`note-${index}`} className="sr-only">
                      {t.suggest} {index + 1}
                    </label>
                    <textarea
                      id={`note-${index}`}
                      value={draft}
                      maxLength={MAX_MESSAGE_LENGTH}
                      rows={4}
                      aria-describedby={`count-${index}`}
                      onChange={(event) => updateDraft(index, event.target.value)}
                      className="min-h-28 w-full max-w-full resize-y bg-transparent font-heading text-base leading-relaxed break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50 tablet:text-lg"
                    />
                    <p id={`count-${index}`} className="text-sm text-muted-foreground">
                      {draft.length}/{MAX_MESSAGE_LENGTH} {t.characters}
                    </p>
                    {auth.user ? null : <p className="text-sm text-muted-foreground">{t.loginToSave}</p>}
                    <Button type="button" className="h-11 w-full" disabled={!canSave} onClick={() => void onSave(index)}>
                      {savingIndex === index ? t.saving : savedIndexes.includes(index) ? t.saved : t.save}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {auth.user ? (
        <section className="grid min-w-0 gap-3">
          <h2 className="font-heading text-xl font-semibold tablet:text-2xl">{t.savedTitle}</h2>
          {saved.error ? <Notice tone="error">{t.savedError}</Notice> : null}
          {saved.messages.length === 0 && !saved.error ? (
            <p className="text-sm text-muted-foreground">{t.savedEmpty}</p>
          ) : null}
          {saved.messages.length > 0 ? (
            <ul className="grid gap-3">
              {saved.messages.map((message) => (
                <li key={message.id} className={`${panel} grid gap-3 p-4 tablet:grid-cols-[minmax(0,1fr)_auto] tablet:items-start`}>
                  <div className="grid min-w-0 gap-2">
                    <p className="font-heading text-base leading-relaxed break-words whitespace-pre-wrap tablet:text-lg">{message.text}</p>
                    <p className="text-sm text-muted-foreground">
                      {labelFor(t.occasions, message.occasion)}, {labelFor(t.relationships, message.relationship)}
                    </p>
                    {message.createdAt ? (
                      <p className="text-sm text-muted-foreground">
                        <time dateTime={message.createdAt.toISOString()}>{message.createdAt.toLocaleString(dateLocale)}</time>
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 w-full tablet:w-auto"
                    disabled={deletingId === message.id}
                    onClick={() => void onDelete(message.id)}
                  >
                    {deletingId === message.id ? t.deleting : t.delete}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      </main>
    </div>
  );
}

const shell =
  "mx-auto w-full min-w-0 max-w-[1440px] ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] tablet:ps-8 tablet:pe-8";

const headerShell =
  "mx-auto w-full min-w-0 max-w-[1440px] ps-[max(1rem,env(safe-area-inset-left))] pe-[max(4.5rem,env(safe-area-inset-right))] tablet:ps-8";

const panel = "min-w-0 rounded-2xl bg-card shadow-[0_1px_2px_#6d699914] ring-1 ring-[#6d699933]";

function onNoteEnter(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  liftCard(event.currentTarget, -4);
}

function onNoteLeave(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  liftCard(event.currentTarget, 0);
}

function LanguageCorner({
  language,
  label,
  onChange,
  options,
}: {
  language: LanguageId;
  label: string;
  onChange: (language: LanguageId) => void;
  options: Array<{ value: LanguageId; label: string }>;
}) {
  const current = options.find((option) => option.value === language)?.label ?? "";
  return (
    <Select
      value={language}
      onValueChange={(next) => {
        if (next === "pt" || next === "en" || next === "es") onChange(next);
      }}
    >
      <SelectTrigger
        id="ui-language"
        aria-label={`${label}: ${current}`}
        className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-40 size-11 w-11 justify-center rounded-full border-border bg-background p-0 text-primary shadow-[0_1px_2px_#6d699914] [&_svg.lucide-chevron-down]:hidden"
      >
        <Languages aria-hidden="true" />
        <SelectValue className="sr-only">{() => current}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" className="max-w-[calc(100vw-2rem)]">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Choice<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Select
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next as T);
        }}
      >
        <SelectTrigger id={id} className="h-11 w-full min-w-0 max-w-full">
          <SelectValue>
            {(selected: string | null) => options.find((option) => option.value === selected)?.label ?? ""}
          </SelectValue>
        </SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-2rem)]">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: string }) {
  const className =
    tone === "error"
      ? "border-destructive/40 bg-destructive/10 text-destructive"
      : "border-[#6d699933] bg-[#b5afff1f] text-foreground";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`min-w-0 rounded-lg border px-3 py-2 text-sm break-words ${className}`}>
      {children}
    </p>
  );
}

function labelFor(labels: Record<string, string>, id: string): string {
  return labels[id] ?? id;
}
