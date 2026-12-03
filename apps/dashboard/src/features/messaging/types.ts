export type CallMode = "voice" | "video";

type MessageFrom = "me" | "analyst";

export interface Message {
  id: number;
  from: MessageFrom;
  text: string;
  time: string;
  read?: boolean;
}
