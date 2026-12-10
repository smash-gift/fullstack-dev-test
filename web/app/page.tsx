import { Suggester } from '@/components/Suggester';

export default function HomePage() {
  return (
    <main className="page">
      <header className="header">
        <h1>Mensagens para cartão-presente</h1>
        <p>
          Escolha a ocasião e o seu relacionamento com quem vai receber. Em segundos você recebe de
          2 a 3 ideias de mensagem curtinhas, prontas para escrever no cartão.
        </p>
      </header>

      <Suggester />
    </main>
  );
}
