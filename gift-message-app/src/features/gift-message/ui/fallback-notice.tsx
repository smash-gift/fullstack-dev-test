import { InfoIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function FallbackNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert>
      <InfoIcon />
      <AlertTitle>Estas são mensagens padrão</AlertTitle>
      <AlertDescription>
        <p>
          A IA está indisponível agora, então aqui vão algumas mensagens
          clássicas, em inglês.
        </p>
        <Button variant="outline" className="h-11" onClick={onRetry}>
          Tentar de novo
        </Button>
      </AlertDescription>
    </Alert>
  );
}
