import { NextResponse } from 'next/server';
import { BackendError, requestSuggestions } from '@/lib/backend';

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: 'INVALID_JSON', message: 'O corpo da requisição deve ser JSON válido.' } },
      { status: 400 },
    );
  }

  try {
    const result = await requestSuggestions(body);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof BackendError) {
      const response = NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: error.status },
      );

      if (error.retryAfter) {
        response.headers.set('retry-after', error.retryAfter);
      }

      return response;
    }

    return NextResponse.json(
      { error: { code: 'INTERNAL', message: 'Erro inesperado ao gerar sugestões.' } },
      { status: 500 },
    );
  }
}
