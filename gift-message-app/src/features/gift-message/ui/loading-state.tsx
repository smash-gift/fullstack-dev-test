import { Skeleton } from '@/components/ui/skeleton';

export function LoadingState() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <p className="sr-only">Escrevendo suas mensagens…</p>
      {[1, 2, 3].map((line) => (
        <Skeleton key={line} className="h-20 w-full rounded-xl" />
      ))}
    </div>
  );
}
