// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIdToken } from '@/infra/firebase/auth';
import { QueryProvider } from '@/shared/providers/query-provider';
import { GiftMessageContainer } from './gift-message-container';

vi.mock('@/infra/firebase/auth', () => ({ getIdToken: vi.fn() }));

const REQUEST_ID = '6f1c2a4e-3b7d-4c8e-9f0a-1b2c3d4e5f60';
const FIRST = ['Feliz aniversário!', 'Que seu ano seja lindo.', 'Parabéns!'];
const SECOND = ['Muitas felicidades!', 'Um brinde a você.', 'Que dia bom!'];
const THIRD = ['Viva!', 'Saúde e paz.', 'Tudo de bom!'];

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(getIdToken).mockResolvedValue('id-token');
});

// Without Vitest globals, Testing Library cannot register its own cleanup.
afterEach(cleanup);

function replyWith(status: number, body: unknown, headers?: HeadersInit) {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

function suggestions(texts: string[], source = 'llm') {
  return {
    requestId: REQUEST_ID,
    source,
    suggestions: texts.map((text, index) => ({ id: `${index}`, text })),
  };
}

function apiError(code: string) {
  return { error: { code, message: 'From the API.' }, requestId: REQUEST_ID };
}

function sentBodies(): unknown[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

function sentTokens(): (string | null)[] {
  return fetchMock.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get('Authorization'),
  );
}

function renderPage() {
  const user = userEvent.setup();
  render(<GiftMessageContainer />, { wrapper: QueryProvider });
  return user;
}

async function submit(occasion = 'Aniversário', relationship = 'Amiga') {
  const user = renderPage();
  await user.type(screen.getByLabelText('Ocasião'), occasion);
  await user.type(screen.getByLabelText('Relacionamento'), relationship);
  await user.click(screen.getByRole('button', { name: 'Gerar mensagens' }));
  return user;
}

async function shownSuggestions() {
  const list = await screen.findByRole('list');
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
}

const results = () => screen.getByRole('region', { name: 'Sugestões' });

describe('GiftMessageContainer', () => {
  it('starts with the form and no results', () => {
    renderPage();

    expect(
      screen.getByRole('button', { name: 'Gerar mensagens' }),
    ).toBeEnabled();
    expect(results()).toBeEmptyDOMElement();
  });

  it('shows the rule under an invalid field without calling the API', async () => {
    await submit('a');

    expect(
      await screen.findByText(
        'Use de 2 a 50 letras, espaços, hífens ou apóstrofos.',
      ),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows skeletons while it writes, then the 3 suggestions', async () => {
    let respond!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => (respond = resolve)),
    );

    await submit();

    expect(
      await within(results()).findByText('Escrevendo suas mensagens…'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Escrevendo…' })).toBeDisabled();

    respond(Response.json(suggestions(FIRST)));

    expect(await shownSuggestions()).toEqual(FIRST);
    expect(results()).toHaveFocus();
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/suggestions');
    expect(sentTokens()).toEqual(['Bearer id-token']);
    expect(sentBodies()).toEqual([
      {
        occasion: 'birthday',
        relationship: 'female_friend',
        tone: 'heartfelt',
        exclude: [],
      },
    ]);
  });

  it('shows the fallback notice with the default messages', async () => {
    replyWith(200, suggestions(FIRST, 'fallback'));

    await submit();

    expect(
      await screen.findByText('Estas são mensagens padrão'),
    ).toBeInTheDocument();
    expect(await shownSuggestions()).toEqual(FIRST);
  });

  it('excludes every message shown when asked for different ones', async () => {
    replyWith(200, suggestions(FIRST));
    replyWith(200, suggestions(SECOND));
    replyWith(200, suggestions(THIRD));
    const user = await submit();

    await screen.findByText(FIRST[0]!);
    await user.click(screen.getByRole('button', { name: 'Gerar outras' }));
    await screen.findByText(SECOND[0]!);
    await user.click(screen.getByRole('button', { name: 'Gerar outras' }));

    expect(await shownSuggestions()).toEqual(THIRD);
    expect(sentBodies()).toEqual([
      expect.objectContaining({ exclude: [] }),
      expect.objectContaining({ exclude: FIRST }),
      expect.objectContaining({ exclude: [...FIRST, ...SECOND] }),
    ]);
  });

  it('starts the exclusions over after an input changes', async () => {
    replyWith(200, suggestions(FIRST));
    replyWith(200, suggestions(SECOND));
    const user = await submit();

    await screen.findByText(FIRST[0]!);
    await user.click(screen.getByRole('radio', { name: 'Divertido' }));
    await user.click(screen.getByRole('button', { name: 'Gerar outras' }));

    expect(await shownSuggestions()).toEqual(SECOND);
    expect(sentBodies()[1]).toEqual({
      occasion: 'birthday',
      relationship: 'female_friend',
      tone: 'funny',
      exclude: [],
    });
  });

  it('tells how long to wait after a 429', async () => {
    replyWith(429, apiError('RATE_LIMITED'), { 'Retry-After': '30' });

    await submit();

    expect(
      await screen.findByText(
        'Muitas solicitações. Tente de novo em 30 segundos.',
      ),
    ).toBeInTheDocument();
  });

  it('retries the same request after an error', async () => {
    replyWith(500, apiError('INTERNAL_ERROR'));
    replyWith(200, suggestions(FIRST));
    const user = await submit();

    expect(
      await screen.findByText('Algo deu errado do nosso lado. Tente de novo.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await shownSuggestions()).toEqual(FIRST);
    expect(sentBodies()[1]).toEqual(sentBodies()[0]);
  });

  it('renews a refused token once before showing an error', async () => {
    vi.mocked(getIdToken).mockImplementation(async (forceRefresh) =>
      forceRefresh ? 'fresh-token' : 'stale-token',
    );
    replyWith(401, apiError('UNAUTHENTICATED'));
    replyWith(200, suggestions(FIRST));

    await submit();

    expect(await shownSuggestions()).toEqual(FIRST);
    expect(sentTokens()).toEqual(['Bearer stale-token', 'Bearer fresh-token']);
  });
});
