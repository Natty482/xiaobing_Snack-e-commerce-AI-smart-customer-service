import type items from "./products.json";

export type ResponseCard = {
  reply: string;
  products?: typeof items;
  tags?: string[];
  steps?: string[];
  suggest?: string[];
  pause?: { event_id: string; type: number };
  error?: string;
  failedIndex?: number;
  conversation?: string;
  called?: number[];
};
