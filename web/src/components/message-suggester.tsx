"use client";

import { useState, type FormEvent } from "react";
import { useSuggestions } from "@/hooks/use-suggestions";

const occasions = ["Aniversário", "Casamento", "Agradecimento", "Formatura", "Nascimento", "Natal"];
const relationships = ["Amigo(a)", "Colega", "Mãe", "Pai", "Parceiro(a)", "Irmão(ã)"];

function EnvelopeIllustration({ animated = false }: { animated?: boolean }) {
  return (
    <svg className={`envelope-illustration${animated ? " envelope-animated" : ""}`} viewBox="0 0 180 170" fill="none" aria-hidden="true">
      <g className="envelope-sparkle envelope-sparkle-left" stroke="currentColor" strokeWidth="1.3">
        <path d="M13 57v11M7.5 62.5h11" />
      </g>
      <g className="envelope-sparkle envelope-sparkle-right" stroke="currentColor" strokeWidth="1.3">
        <path d="M152 28v11M146.5 33.5h11" />
      </g>
      <path className="envelope-sparkle envelope-sparkle-trail" d="m151 121 3 4 3-4 3 4 3-4" stroke="currentColor" strokeWidth="1.2" />
      <rect x="38" y="84" width="116" height="69" rx="2" fill="#DFB891" opacity=".48" />
      <rect className="envelope-letter" x="34" y="18" width="102" height="105" rx="2" fill="#FFF9EC" stroke="#DCAA83" />
      <path className="envelope-write-line envelope-write-line-one" d="M47 36h68" stroke="#DBA79E" strokeWidth="1" />
      <path className="envelope-write-line envelope-write-line-two" d="M47 46h50" stroke="#DBA79E" strokeWidth="1" />
      <path className="envelope-write-line envelope-write-line-three" d="M47 56h63" stroke="#DBA79E" strokeWidth="1" />
      <path className="envelope-heart" d="M84 75c-4.5-8-16-3-12 5 2 4 12 12 14 14s12-10 14-14c4-8-7.5-13-12-5l-2 3-2-3Z" fill="#A63E58" />
      <path d="M24 75 84 121l61-46v66H24V75Z" fill="#F6D9DB" stroke="#A9455E" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="m24 141 51-41M145 141l-51-41M24 75l60 46 61-46" stroke="#A9455E" strokeWidth="1.2" />
      <circle cx="84.5" cy="121" r="9" fill="#A63E58" />
      <path d="M84.5 116v10m-5-5h10" stroke="#FFF3DF" strokeWidth="1.2" />
    </svg>
  );
}

export function MessageSuggester() {
  const [occasion, setOccasion] = useState("Aniversário");
  const [relationship, setRelationship] = useState("Amigo(a)");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copyErrorIndex, setCopyErrorIndex] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { state, history, historyStatus, historyError, loadHistory, generate } = useSuggestions();

  function toggleHistory() {
    if (!historyOpen) void loadHistory();
    setHistoryOpen((open) => !open);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanOccasion = occasion.trim();
    const cleanRelationship = relationship.trim();
    if (!cleanOccasion || !cleanRelationship) return;
    setHistoryOpen(false);
    setCopiedIndex(null);
    setCopyErrorIndex(null);
    void generate(cleanOccasion, cleanRelationship);
  }

  async function copySuggestion(message: string, index: number) {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedIndex(index);
      setCopyErrorIndex(null);
    } catch {
      setCopiedIndex(null);
      setCopyErrorIndex(index);
    }
  }

  return (
    <main className="page-shell">
      <header className="site-header">
        <div className="brand" aria-label="MensagerIA">
          <span className="brand-icon" aria-hidden="true">✳</span>
          <span>Mensager<span className="brand-accent">IA</span></span>
        </div>
        <span className="header-note">Uma mensagem que combina com o momento.</span>
      </header>

      <div className="content-grid">
        <div className="left-stack">
          <section className="intro-panel paper-card" aria-labelledby="page-title">
            <div className="eyebrow"><span aria-hidden="true">✦</span> PRESENTES COM SIGNIFICADO</div>
            <h1 id="page-title">O presente é<br />especial.<br /><em>As Mensagens<br />também.</em></h1>
            <p className="intro-copy">Encontre a mensagem ideal para acompanhar seu cartão. Conte a ocasião e para quem é o presente; a gente ajuda com as palavras.</p>
          </section>

          <form className="message-form paper-card" onSubmit={submit}>
            <div className="field-group">
              <label htmlFor="occasion">Qual é a ocasião?</label>
              <p className="field-hint">Escolha uma sugestão ou escreva a sua.</p>
              <input id="occasion" name="occasion" type="text" list="occasion-options" value={occasion} onChange={(event) => setOccasion(event.target.value)} maxLength={60} required placeholder="Ex.: Aniversário" autoComplete="off" />
              <datalist id="occasion-options">{occasions.map((item) => <option value={item} key={item} />)}</datalist>
            </div>

            <div className="field-group">
              <label htmlFor="relationship">Para quem é o presente?</label>
              <p className="field-hint">Qual é a relação entre vocês?</p>
              <input id="relationship" name="relationship" type="text" list="relationship-options" value={relationship} onChange={(event) => setRelationship(event.target.value)} maxLength={60} required placeholder="Ex.: Amigo(a)" autoComplete="off" />
              <datalist id="relationship-options">{relationships.map((item) => <option value={item} key={item} />)}</datalist>
            </div>

            <button className="submit-button" type="submit" disabled={state.status === "loading"}>
              {state.status === "loading" ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">✦</span>}
              {state.status === "loading" ? "Criando mensagens..." : "Criar mensagens"}
              {state.status !== "loading" && <span className="button-arrow" aria-hidden="true">↗</span>}
            </button>
          </form>
        </div>

        <div className="results-wrap">
        <section className={`results-panel paper-card${historyOpen ? " history-open" : ""}${state.status === "success" ? " has-suggestions" : ""}`} aria-labelledby="results-title" aria-live="polite">
          <div className="results-topline"><span>SEU CARTÃO, NOSSAS MENSAGENS</span><span className="topline-star" aria-hidden="true">✳</span></div>
          <div className="results-content" inert={historyOpen} aria-hidden={historyOpen}>
            {state.status === "idle" && (
              <div className="empty-state">
                <EnvelopeIllustration />
                <h2 id="results-title">A inspiração começa<br />aqui.</h2>
                <p>Preencha os campos ao lado e descubra ideias para deixar seu presente ainda mais pessoal.</p>
              </div>
            )}
            {state.status === "loading" && (
              <div className="feedback-state" role="status">
                <EnvelopeIllustration animated />
                <h2 id="results-title">Encontrando as palavras...</h2>
                <p>Estamos preparando algumas sugestões para você.</p>
              </div>
            )}
            {state.status === "error" && (
              <div className="feedback-state" role="alert">
                <div className="feedback-icon" aria-hidden="true">!</div>
                <h2 id="results-title">Não deu certo desta vez.</h2>
                <p>{state.message}</p>
                <button className="retry-button" type="button" onClick={() => void generate(occasion.trim(), relationship.trim())}>Tentar novamente <span aria-hidden="true">↗</span></button>
              </div>
            )}
            {state.status === "success" && (
              <div className="suggestions-state">
                <h2 id="results-title">Mensagens para alguém<br />especial.</h2>
                <p className="result-subtitle">{state.result.suggestions.length} sugestões para o seu cartão.</p>
                <ol className="suggestions-list">
                  {state.result.suggestions.map((suggestion, index) => (
                    <li key={`${index}-${suggestion}`}>
                      <div className="suggestion-heading"><span>0{index + 1} · {index === 0 ? "CARINHOSA" : index === 1 ? "INSPIRADORA" : "DESCONTRAÍDA"}</span><span className="suggestion-heart" aria-hidden="true">♡</span></div>
                      <p>{suggestion}</p>
                      <button className="copy-button" type="button" onClick={() => void copySuggestion(suggestion, index)}>
                        {copiedIndex === index ? "Copiada!" : copyErrorIndex === index ? "Não foi possível copiar" : "Copiar mensagem"}
                      </button>
                    </li>
                  ))}
                </ol>
                {state.result.source === "fallback" && (
                  <p className="fallback-note" role="status">O gerador está temporariamente indisponível. Estas são sugestões prontas para você continuar.</p>
                )}
              </div>
            )}
          </div>
          <div className="history-section">
            <button
              className="history-toggle"
              type="button"
              aria-expanded={historyOpen}
              aria-controls="message-history"
              onClick={toggleHistory}
            >
              <span aria-hidden="true">✦</span>
              {historyOpen ? "Ocultar histórico" : "Veja o que já escrevi"}
              <span className="history-toggle-arrow" aria-hidden="true">{historyOpen ? "↓" : "↑"}</span>
            </button>
              <div id="message-history" className="history-content" tabIndex={historyOpen ? 0 : -1} aria-label="Histórico de mensagens" aria-hidden={!historyOpen}>
                {historyStatus === "loading" ? (
                  <p className="history-empty" role="status">Carregando histórico...</p>
                ) : historyStatus === "error" ? (
                  <div className="history-feedback" role="alert">
                    <p>{historyError}</p>
                    <button type="button" onClick={() => void loadHistory()}>Tentar novamente</button>
                  </div>
                ) : history.length === 0 ? (
                  <p className="history-empty">Ainda não há mensagens no histórico compartilhado.</p>
                ) : (
                  <ol className="history-list">
                    {history.map((entry) => (
                      <li key={entry.id} className="history-entry">
                        <div className="history-entry-heading">
                          <strong>{entry.occasion} · {entry.relationship}</strong>
                          <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</time>
                        </div>
                        <p className="history-message">{entry.message}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
          </div>
        </section>
        </div>
      </div>
      <footer className="site-footer"><span>Pequenos gestos. Grandes sentimentos.</span><span>MENSAGERIA © 2026</span></footer>
    </main>
  );
}
