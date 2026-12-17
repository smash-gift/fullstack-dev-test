"use client";

import { useEffect, useState } from "react";
import { watchMessages, type SavedMessage } from "@/lib/messages";

export function useSavedMessages(uid: string | null) {
  const [state, setState] = useState<{ uid: string; messages: SavedMessage[]; error: boolean } | null>(null);

  useEffect(() => {
    if (!uid) return;
    return watchMessages(
      uid,
      (next) => setState({ uid, messages: next, error: false }),
      () => setState({ uid, messages: [], error: true }),
    );
  }, [uid]);

  if (!uid || state?.uid !== uid) return { messages: [], error: false };
  return { messages: state.messages, error: state.error };
}
