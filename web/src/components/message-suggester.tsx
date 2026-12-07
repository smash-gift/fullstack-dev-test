"use client";

import { useState, type FormEvent } from "react";
import { useSuggestions } from "@/hooks/use-suggestions";

const occasions = ["Aniversário", "Casamento", "Agradecimento", "Formatura", "Nascimento", "Natal"];
const relationships = ["Amigo(a)", "Colega", "Mãe", "Pai", "Parceiro(a)", "Irmão(ã)"];

export function MessageSuggester() {
  const [occasion, setOccasion] = useState("Aniversário");
  const [relationship, setRelationship] = useState("Amigo(a)");
  const { state, generate } = useSuggestions();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanOccasion = occasion.trim();
    const cleanRelationship = relationship.trim();
    if (!cleanOccasion || !cleanRelationship) return;
    void generate(cleanOccasion, cleanRelationship);
  }

  return (
    <main className="page-shell">
      <header className="site-header">
        <div className="brand" aria-label="Palavra Certa">
          <span className="brand-icon" aria-hidden="true">✳</span>
          <span>palavra<span className="brand-accent">certa</span></span>
        </div>
        <span className="header-note">Uma mensagem que combina com o momento</span>
      </header>

      <div className="content-grid">
        <section className="intro-panel" aria-labelledby="page-title">
          <div className="eyebrow"><span className="eyebrow-dot" /> PRESENTES COM SIGNIFICADO</div>
          <h1 id="page-title">O presente é especial.<br /><em>As palavras também.</em></h1>
          <p className="intro-copy">Encontre a mensagem ideal para acompanhar seu cartão. Conte a ocasião e para quem é o presente; a gente ajuda com as palavras.</p>

          <form className="message-form" onSubmit={submit}>
            <div className="field-group">
              <label htmlFor="occasion">Qual é a ocasião?</label>
              <p className="field-hint">Escolha uma sugestão ou escreva a sua.</p>
              <input
                id="occasion"
                name="occasion"
                type="text"
                list="occasion-options"
                value={occasion}
                onChange={(event) => setOccasion(event.target.value)}
                maxLength={60}
                required
                placeholder="Ex.: Aniversário"
                autoComplete="off"
              />
              <datalist id="occasion-options">{occasions.map((item) => <option value={item} key={item} />)}</datalist>
            </div>

            <div className="field-group">
              <label htmlFor="relationship">Para quem é o presente?</label>
              <p className="field-hint">Qual é a relação entre vocês?</p>
              <input
                id="relationship"
                name="relationship"
                type="text"
                list="relationship-options"
                value={relationship}
                onChange={(event) => setRelationship(event.target.value)}
                maxLength={60}
                required
                placeholder="Ex.: Amigo(a)"
                autoComplete="off"
              />
              <datalist id="relationship-options">{relationships.map((item) => <option value={item} key={item} />)}</datalist>
            </div>

            <button className="submit-button" type="submit" disabled={state.status === "loading"}>
              {state.status === "loading" ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">✦</span>}
              {state.status === "loading" ? "Criando mensagens..." : "Criar mensagens"}
              {state.status !== "loading" && <span className="button-arrow" aria-hidden="true">↗</span>}
            </button>
            <p className="form-footnote">Mensagens curtas, prontas para inspirar seu cartão.</p>
          </form>
        </section>

        <section className="results-panel" aria-labelledby="results-title" aria-live="polite">
          <div className="results-topline"><span>SEU CARTÃO, SUAS PALAVRAS</span><span className="topline-star" aria-hidden="true">✳</span></div>
          <div className="results-content">
            {state.status === "idle" && (
              <div className="empty-state">
                <div className="envelope-illustration" aria-hidden="true"><span>✦</span></div>
                <h2 id="results-title">A inspiração começa aqui.</h2>
                <p>Preencha os campos ao lado e descubra ideias para deixar seu presente ainda mais pessoal.</p>
              </div>
            )}
            {state.status === "loading" && (
              <div className="feedback-state" role="status">
                <div className="loading-sparkle" aria-hidden="true">✳</div>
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
                <span className="result-kicker">FEITO PARA VOCÊ</span>
                <h2 id="results-title">Escolha a que toca o coração.</h2>
                <p className="result-subtitle">Aqui estão algumas ideias para o seu cartão:</p>
                <ol className="suggestions-list">
                  {state.result.suggestions.map((suggestion, index) => (
                    <li key={`${index}-${suggestion}`}>
                      <span className="suggestion-number">0{index + 1}</span>
                      <p>{suggestion}</p>
                    </li>
                  ))}
                </ol>
                {state.result.source === "fallback" && (
                  <p className="fallback-note" role="status">O gerador está temporariamente indisponível. Estas são sugestões prontas para você continuar.</p>
                )}
              </div>
            )}
          </div>
          <div className="results-footer"><span>✦</span> FEITO COM CARINHO, PARA SER ESCRITO À MÃO</div>
        </section>
      </div>
      <footer className="site-footer"><span>Pequenos gestos. Grandes sentimentos.</span><span>PALAVRA CERTA © 2026</span></footer>
    </main>
  );
}
