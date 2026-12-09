import { CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type SuggestionCardProps = {
  text: string;
  onCopy: (text: string) => void;
};

export function SuggestionCard({ text, onCopy }: SuggestionCardProps) {
  return (
    <Card size="sm">
      <CardContent className="flex items-start gap-3">
        <p className="flex-1 text-base leading-relaxed">{text}</p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label="Copiar mensagem"
          onClick={() => onCopy(text)}
        >
          <CopyIcon />
        </Button>
      </CardContent>
    </Card>
  );
}
