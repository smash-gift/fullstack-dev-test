import { Check, Copy } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { useCopyToClipboard } from "../hooks/use-copy-to-clipboard";

export function MessageCard({ message }: { message: string }) {
  const messageId = useId();
  const { copied, copy } = useCopyToClipboard(message);
  const Icon = copied ? Check : Copy;

  return (
    <Card className="gap-3 py-4">
      <CardContent className="px-4">
        <p id={messageId} className="text-base break-words">
          {message}
        </p>
      </CardContent>
      <CardFooter className="justify-end px-4">
        <Button
          type="button"
          variant="outline"
          className="h-11 min-w-24"
          aria-describedby={messageId}
          onClick={copy}
        >
          <Icon aria-hidden="true" />
          {copied ? "Copied" : "Copy"}
        </Button>
        <span aria-live="polite" className="sr-only">
          {copied ? "Message copied" : ""}
        </span>
      </CardFooter>
    </Card>
  );
}
