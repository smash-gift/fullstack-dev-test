"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { Gift, Languages, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useSavedMessages } from "@/hooks/use-saved-messages";
import { useI18n } from "@/lib/i18n";
import { deleteMessage, saveMessage, type SavedMessage } from "@/lib/messages";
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

type AccountActions = {
  savingIndex: number | null;
  savedIndexes: number[];
  saveError: boolean;
  deletingId: string | null;
};

type ActionBook = {
  byUid: Record<string, AccountActions>;
};

const EMPTY_ACTIONS: AccountActions = {
  savingIndex: null,
  savedIndexes: [],
  saveError: false,
  deletingId: null,
};

type SuggestionDrafts = {
  lines: string[];
  source: "llm" | "fallback";
  occasion: OccasionId;
  relationship: RelationshipId;
};

function isRateLimit(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return error.code === "functions/resource-exhausted" || error.code === "resource-exhausted";
}

function accountKey(uid: string | null): string {
  return uid ?? "";
}

function writeActions(
  book: ActionBook,
  uid: string | null,
  patch: (actions: AccountActions) => AccountActions,
): ActionBook {
  const key = accountKey(uid);
  const current = book.byUid[key] ?? EMPTY_ACTIONS;
  return { byUid: { ...book.byUid, [key]: patch(current) } };
}

export function Suggester() {
  const { t, language, setLanguage } = useI18n();
  const auth = useAuth();
  const accountUid = auth.user?.uid ?? null;
  const saved = useSavedMessages(accountUid);
  const [occasion, setOccasion] = useState<OccasionId>("birthday");
  const [relationship, setRelationship] = useState<RelationshipId>("friend");
  const [messageLanguage, setMessageLanguage] = useState<LanguageId>("pt");
  const [suggestion, setSuggestion] = useState<SuggestionDrafts | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<"down" | "limit" | null>(null);
  const [book, setBook] = useState<ActionBook>({ byUid: {} });
  const { savingIndex, savedIndexes, saveError, deletingId } = book.byUid[accountKey(accountUid)] ?? EMPTY_ACTIONS;
  const [motionTick, setMotionTick] = useState(0);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestRequest = useRef(0);
  const drafts = suggestion?.lines ?? [];
  const source = suggestion?.source ?? null;

  async function onSuggest(event: FormEvent) {
    event.preventDefault();
    const requestedOccasion = occasion;
    const requestedRelationship = relationship;
    const requestedLanguage = messageLanguage;
    const requestId = suggestRequest.current + 1;
    suggestRequest.current = requestId;
    setSuggesting(true);
    setSuggestError(null);
    setBook((current) => writeActions(current, accountUid, (next) => ({ ...next, saveError: false })));
    try {
      const result = await requestSuggestions({
        occasion: requestedOccasion,
        relationship: requestedRelationship,
        language: requestedLanguage,
      });
      if (suggestRequest.current !== requestId) return;
      setSuggestion({
        lines: [...result.suggestions],
        source: result.source,
        occasion: requestedOccasion,
        relationship: requestedRelationship,
      });
      setBook((current) => writeActions(current, accountUid, (next) => ({ ...next, savedIndexes: [] })));
      setCopiedIndex(null);
      setMotionTick((tick) => tick + 1);
    } catch (error) {
      if (suggestRequest.current !== requestId) return;
      setSuggestError(isRateLimit(error) ? "limit" : "down");
    } finally {
      if (suggestRequest.current === requestId) setSuggesting(false);
    }
  }

  function updateDraft(index: number, value: string) {
    setSuggestion((current) => {
      if (!current) return current;
      return {
        ...current,
        lines: current.lines.map((line, lineIndex) => (lineIndex === index ? value : line)),
      };
    });
    setBook((current) =>
      writeActions(current, accountUid, (next) => ({
        ...next,
        savedIndexes: next.savedIndexes.filter((savedIndex) => savedIndex !== index),
      })),
    );
  }

  async function onSave(index: number) {
    const text = drafts[index]?.trim() ?? "";
    const savedFor = auth.user?.uid;
    const savedWith = suggestion;
    if (!savedFor || !savedWith || text.length === 0 || text.length > MAX_MESSAGE_LENGTH) return;
    setBook((current) => writeActions(current, savedFor, (next) => ({ ...next, savingIndex: index, saveError: false })));
    try {
      await saveMessage({
        uid: savedFor,
        text,
        occasion: savedWith.occasion,
        relationship: savedWith.relationship,
      });
      setBook((current) =>
        writeActions(current, savedFor, (next) => ({
          ...next,
          savingIndex: next.savingIndex === index ? null : next.savingIndex,
          savedIndexes: next.savedIndexes.includes(index) ? next.savedIndexes : [...next.savedIndexes, index],
        })),
      );
    } catch {
      setBook((current) =>
        writeActions(current, savedFor, (next) => ({
          ...next,
          savingIndex: next.savingIndex === index ? null : next.savingIndex,
          saveError: true,
        })),
      );
    } finally {
      setBook((current) =>
        writeActions(current, savedFor, (next) => ({
          ...next,
          savingIndex: next.savingIndex === index ? null : next.savingIndex,
        })),
      );
    }
  }

  async function onCopy(index: number) {
    const text = drafts[index] ?? "";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopiedIndex(index);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => {
      setCopiedIndex((current) => (current === index ? null : current));
    }, 2000);
  }

  async function onDelete(id: string) {
    const deletedFor = accountUid;
    setBook((current) => writeActions(current, deletedFor, (next) => ({ ...next, deletingId: id, saveError: false })));
    try {
      await deleteMessage(id);
    } catch {
      setBook((current) => writeActions(current, deletedFor, (next) => ({ ...next, saveError: true })));
    } finally {
      setBook((current) =>
        writeActions(current, deletedFor, (next) => ({
          ...next,
          deletingId: next.deletingId === id ? null : next.deletingId,
        })),
      );
    }
  }

  const dateLocale = language === "pt" ? "pt-BR" : language;

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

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
      <header data-motion="enter" className="sticky top-0 z-30 border-b border-border bg-background">
        <div className={`${shell} flex h-12 items-center justify-between gap-3`}>
          <p className="min-w-0 font-heading text-xl font-bold tracking-tight text-primary">Smash</p>
          <div className="flex shrink-0 flex-row flex-nowrap items-center gap-2">
            <LanguageCorner
              language={language}
              label={t.uiLanguage}
              onChange={setLanguage}
              options={LANGUAGE_IDS.map((id) => ({ value: id, label: t.languages[id] }))}
            />
            <AccountButton
              ready={auth.ready}
              email={auth.user?.email ?? auth.user?.uid ?? null}
              signedIn={Boolean(auth.user)}
              messages={saved.messages}
              savedError={saved.error}
              actionError={saveError}
              deletingId={deletingId}
              dateLocale={dateLocale}
              t={t}
              onSignIn={() => void auth.signIn()}
              onSignOut={() => void auth.signOut()}
              onDelete={(id) => void onDelete(id)}
            />
          </div>
        </div>
      </header>

      <main className={`${shell} flex flex-1 flex-col gap-4 py-4 tablet:gap-8 tablet:py-8`}>
      <section
        data-motion="enter"
        className="overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#290e43_0%,#6a23a9_100%)] px-5 py-5 text-primary-foreground shadow-[0_4px_12px_#6d699929] tablet:px-8 tablet:py-10"
      >
        <h1 className="max-w-full font-heading text-3xl font-bold leading-tight tracking-tight tablet:text-4xl">
          {t.appTitle}
        </h1>
        <p className="mt-2 max-w-prose text-base leading-snug text-primary-foreground/80">{t.appSubtitle}</p>
      </section>

      {auth.error ? <Notice tone="error">{t.authError}</Notice> : null}
      {suggestError ? <Notice tone="error">{suggestError === "limit" ? t.rateLimit : t.serviceError}</Notice> : null}
      {saveError ? <Notice tone="error">{t.actionError}</Notice> : null}

      <div className="flex w-full min-w-0 flex-col items-start gap-4 tablet:flex-row tablet:gap-8">
        <Card
          data-motion="enter"
          className={`${panel} w-full [--card-spacing:--spacing(3)] tablet:sticky tablet:top-14 tablet:w-[16.5rem] tablet:shrink-0 tablet:[--card-spacing:--spacing(4)]`}
        >
          <form onSubmit={(event) => void onSuggest(event)}>
            <CardContent className="grid gap-3 tablet:gap-4">
              <Choice
                id="occasion"
                label={t.occasion}
                value={occasion}
                onChange={setOccasion}
                disabled={suggesting}
                options={OCCASION_IDS.map((id) => ({ value: id, label: t.occasions[id] }))}
              />
              <Choice
                id="relationship"
                label={t.relationship}
                value={relationship}
                onChange={setRelationship}
                disabled={suggesting}
                options={RELATIONSHIP_IDS.map((id) => ({ value: id, label: t.relationships[id] }))}
              />
              <Choice
                id="message-language"
                label={t.messageLanguage}
                value={messageLanguage}
                onChange={setMessageLanguage}
                disabled={suggesting}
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
          <EmptyColumn text={t.emptyHint} />
        ) : (
          <section ref={sheetRef} className="grid min-w-0 w-full max-w-xl gap-2 tablet:max-w-none tablet:flex-1" aria-label={t.suggestions}>
            <div className="grid gap-1">
              <h2 className="text-sm font-medium text-muted-foreground">{t.suggestions}</h2>
              {auth.ready && !auth.user ? (
                <p className="text-xs leading-snug text-muted-foreground">{t.loginToSave}</p>
              ) : null}
              {source === "fallback" ? (
                <p role="status" className="text-xs leading-snug text-muted-foreground">
                  {t.fallbackNotice}
                </p>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-3 desktop:grid-cols-3" aria-live="polite">
            {drafts.map((draft, index) => {
              const text = draft.trim();
              const canSave =
                Boolean(auth.user) &&
                suggestion !== null &&
                text.length > 0 &&
                text.length <= MAX_MESSAGE_LENGTH &&
                savingIndex !== index;
              return (
                <Card
                  key={index}
                  size="sm"
                  data-motion="note"
                  className={`${panel} w-full`}
                  onPointerEnter={onNoteEnter}
                  onPointerLeave={onNoteLeave}
                >
                  <CardContent className="grid gap-2">
                    <label htmlFor={`note-${index}`} className="sr-only">
                      {t.suggest} {index + 1}
                    </label>
                    <FittingTextarea
                      id={`note-${index}`}
                      value={draft}
                      describedBy={`count-${index}`}
                      onChange={(value) => updateDraft(index, value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p id={`count-${index}`} className="text-xs text-muted-foreground">
                        {draft.length}/{MAX_MESSAGE_LENGTH} {t.characters}
                      </p>
                      <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8"
                          aria-live="polite"
                          onClick={() => void onCopy(index)}
                        >
                          {copiedIndex === index ? t.copied : t.copy}
                        </Button>
                        <Button type="button" className="h-8 shrink-0" disabled={!canSave} onClick={() => void onSave(index)}>
                          {savingIndex === index ? t.saving : savedIndexes.includes(index) ? t.saved : t.save}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            </div>
          </section>
        )}
      </div>
      </main>
    </div>
  );
}

const shell =
  "mx-auto w-full min-w-0 max-w-[1440px] ps-[max(1rem,env(safe-area-inset-left))] pe-[max(1rem,env(safe-area-inset-right))] tablet:ps-8 tablet:pe-8";

const panel = "min-w-0 rounded-2xl bg-card shadow-[0_1px_2px_#6d699914] ring-1 ring-[#6d699933]";

const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-background p-0 text-primary shadow-[0_1px_2px_#6d699914] outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4";

function EmptyColumn({ text }: { text: string }) {
  return (
    <section className="hidden min-w-0 tablet:flex tablet:flex-1 tablet:self-stretch">
      <div className="flex w-full flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-input bg-muted/40 px-8 py-10 text-center">
        <Gift aria-hidden="true" className="size-5 text-muted-foreground" strokeWidth={1.75} />
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{text}</p>
      </div>
    </section>
  );
}

function onNoteEnter(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  liftCard(event.currentTarget, -4);
}

function onNoteLeave(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  liftCard(event.currentTarget, 0);
}

function AccountButton({
  ready,
  email,
  signedIn,
  messages,
  savedError,
  actionError,
  deletingId,
  dateLocale,
  t,
  onSignIn,
  onSignOut,
  onDelete,
}: {
  ready: boolean;
  email: string | null;
  signedIn: boolean;
  messages: SavedMessage[];
  savedError: boolean;
  actionError: boolean;
  deletingId: string | null;
  dateLocale: string;
  t: ReturnType<typeof useI18n>["t"];
  onSignIn: () => void;
  onSignOut: () => void;
  onDelete: (id: string) => void;
}) {
  if (!signedIn) {
    return (
      <button
        type="button"
        className={iconButton}
        aria-label={t.signIn}
        title={t.signIn}
        disabled={!ready}
        onClick={onSignIn}
      >
        <UserRound aria-hidden="true" className="size-4" />
      </button>
    );
  }

  const openLabel = email ? `${t.savedTitle}, ${email}` : t.savedTitle;

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className={`${iconButton} border-primary/50 data-popup-open:bg-muted`}
        aria-label={openLabel}
        title={t.savedTitle}
        disabled={!ready}
      >
        <UserRound aria-hidden="true" className="size-4 fill-primary/20" />
      </PopoverTrigger>
      <PopoverContent align="end" side="bottom" sideOffset={8} className="w-[min(20rem,calc(100vw-1.5rem))] p-0">
        {email ? <p className="truncate border-b border-border px-3 py-2.5 text-sm text-muted-foreground">{email}</p> : null}
        <PopoverTitle className="px-3 pt-3 text-sm">{t.savedTitle}</PopoverTitle>
        <div className="max-h-[min(16rem,calc(100dvh-8rem))] overflow-y-auto px-3 py-2">
          {savedError ? <Notice tone="error">{t.savedError}</Notice> : null}
          {actionError ? <Notice tone="error">{t.actionError}</Notice> : null}
          {messages.length === 0 && !savedError ? <p className="py-2 text-sm text-muted-foreground">{t.savedEmpty}</p> : null}
          {messages.length > 0 ? (
            <ul className="grid">
              {messages.map((message) => (
                <li key={message.id} className="grid gap-1 border-b border-border py-2.5 last:border-b-0">
                  <p className="text-sm leading-snug break-words whitespace-pre-wrap">{message.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {labelFor(t.occasions, message.occasion)}, {labelFor(t.relationships, message.relationship)}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    {message.createdAt ? (
                      <time className="text-xs text-muted-foreground" dateTime={message.createdAt.toISOString()}>
                        {message.createdAt.toLocaleString(dateLocale)}
                      </time>
                    ) : (
                      <span />
                    )}
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deletingId === message.id}
                      onClick={() => onDelete(message.id)}
                    >
                      {deletingId === message.id ? t.deleting : t.delete}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="border-t border-border p-2">
          <Button type="button" variant="outline" className="h-9 w-full" onClick={onSignOut}>
            {t.signOut}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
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
        size="sm"
        className={`${iconButton} w-9 max-w-9 justify-center gap-0 rounded-full! border-border! p-0! data-[size=sm]:size-9 data-[size=sm]:rounded-full! [&_svg.lucide-chevron-down]:hidden`}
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

function FittingTextarea({
  id,
  value,
  describedBy,
  onChange,
}: {
  id: string;
  value: string;
  describedBy: string;
  onChange: (value: string) => void;
}) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={fieldRef}
      id={id}
      value={value}
      maxLength={MAX_MESSAGE_LENGTH}
      rows={2}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.target.value)}
      className="w-full max-w-full resize-none overflow-hidden bg-transparent text-sm leading-relaxed break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  );
}

function Choice<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  disabled?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Select
        value={value}
        disabled={disabled}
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
