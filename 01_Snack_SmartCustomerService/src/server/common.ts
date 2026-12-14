import type { ResponseCard } from "../lib/local";
import { ServiceError, type Fields, complete } from "./model";
import type { State } from "./store";
export type Context = {
  q: string;
  state: State;
  prefs: string[];
  ask: (
    name: string,
    prompt: string,
    data: Fields,
  ) => ReturnType<typeof complete>;
  called: number[];
  id: string;
};
export function str(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}
export function list(v: unknown) {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}
export function required(v: unknown) {
  const s = str(v);
  if (!s) throw new ServiceError("工作流返回内容不完整，请重试。");
  return s;
}
export function pause(
  c: Context,
  index: number,
  reply: string,
  data: Fields,
): ResponseCard {
  c.state.pending = { index, event: c.id, data };
  return { reply, pause: { event_id: c.id, type: index } };
}
