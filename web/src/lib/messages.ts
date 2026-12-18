import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  type Timestamp,
} from "firebase/firestore";
import { clientDb } from "@/lib/firebase";
import type { OccasionId, RelationshipId } from "@/lib/options";

export type SavedMessage = {
  id: string;
  text: string;
  occasion: string;
  relationship: string;
  createdAt: Date | null;
};

export async function saveMessage(input: {
  uid: string;
  text: string;
  occasion: OccasionId;
  relationship: RelationshipId;
}): Promise<void> {
  await addDoc(collection(clientDb(), "messages"), {
    uid: input.uid,
    text: input.text,
    occasion: input.occasion,
    relationship: input.relationship,
    createdAt: serverTimestamp(),
  });
}

export async function deleteMessage(id: string): Promise<void> {
  await deleteDoc(doc(clientDb(), "messages", id));
}

export function watchMessages(uid: string, onChange: (messages: SavedMessage[]) => void, onError: () => void): () => void {
  const messagesQuery = query(
    collection(clientDb(), "messages"),
    where("uid", "==", uid),
    orderBy("createdAt", "desc"),
  );
  return onSnapshot(
    messagesQuery,
    (snapshot) => {
      onChange(
        snapshot.docs.map((item) => {
          const data = item.data();
          return {
            id: item.id,
            text: String(data.text ?? ""),
            occasion: String(data.occasion ?? ""),
            relationship: String(data.relationship ?? ""),
            createdAt: toDate(data.createdAt),
          };
        }),
      );
    },
    onError,
  );
}

function toDate(value: unknown): Date | null {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return (value as Timestamp).toDate();
  }
  return null;
}
