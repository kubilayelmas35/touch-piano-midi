import type { InstrumentKind } from "../engine/types";
import { freshState, jumpTo, stagesFor, type PathState, type PathStep, type Skill } from "./path";

/** One of the player's own songs, learnt with the same hand steps as the path. */
export interface PracticeBook {
  ids: string[];
  songs: Record<string, PathState & { at?: number }>;
}

export type PracticeStore = Partial<Record<InstrumentKind, PracticeBook>>;

const INSTRUMENTS: InstrumentKind[] = ["piano", "guitar", "violin"];

export function practiceSteps(instrument: InstrumentKind, skill: Skill, songId: string): PathStep[] {
  return stagesFor(instrument, skill).map((stage) => ({ song: songId, stage, lesson: 0 }));
}

export function readPractice(all: PracticeStore | undefined, instrument: InstrumentKind, skill: Skill, songId: string): PathState {
  const s = all?.[instrument]?.songs?.[songId];
  const max = practiceSteps(instrument, skill, songId).length - 1;
  if (!s || typeof s.step !== "number") return freshState(skill);
  return {
    step: Math.max(0, Math.min(max, Math.round(s.step))),
    speed: typeof s.speed === "number" ? s.speed : freshState(skill).speed,
    wait: s.wait === true,
    tries: typeof s.tries === "number" ? s.tries : 0,
    stars: s.stars && typeof s.stars === "object" ? s.stars : {},
    part: typeof s.part === "number" && s.part >= 0 ? Math.round(s.part) : 0,
  };
}

export function emptyBook(): PracticeBook {
  return { ids: [], songs: {} };
}

function cleanId(id: unknown): string | null {
  return typeof id === "string" && id.length > 0 && id.length < 80 ? id : null;
}

export function sanitizePractice(raw: unknown): PracticeStore {
  const out: PracticeStore = {};
  if (!raw || typeof raw !== "object") return out;
  const src = raw as Record<string, unknown>;
  for (const inst of INSTRUMENTS) {
    const b = src[inst];
    if (!b || typeof b !== "object") continue;
    const bag = b as { ids?: unknown; songs?: unknown };
    const ids = (Array.isArray(bag.ids) ? bag.ids : []).map(cleanId).filter((x): x is string => !!x).slice(0, 40);
    const saved = bag.songs && typeof bag.songs === "object" ? (bag.songs as Record<string, Partial<PathState & { at: number }>>) : {};
    const songs: PracticeBook["songs"] = {};
    for (const id of ids) {
      const s = saved[id];
      const base = freshState("new");
      songs[id] = {
        step: typeof s?.step === "number" && Number.isFinite(s.step) ? Math.max(0, Math.round(s.step)) : 0,
        speed: typeof s?.speed === "number" ? s.speed : base.speed,
        wait: s?.wait === true,
        tries: typeof s?.tries === "number" ? s.tries : 0,
        stars: s?.stars && typeof s.stars === "object" ? s.stars : {},
        part: typeof s?.part === "number" && Number.isFinite(s.part) ? Math.max(0, Math.round(s.part)) : 0,
        at: typeof s?.at === "number" ? s.at : 0,
      };
    }
    if (ids.length) out[inst] = { ids, songs };
  }
  return out;
}

/** Keeps every song either device added. The later progress on a song wins. */
export function mergePractice(a: PracticeStore, b: PracticeStore): PracticeStore {
  const out: PracticeStore = { ...a };
  for (const inst of INSTRUMENTS) {
    const left = a[inst];
    const right = b[inst];
    if (!right) continue;
    if (!left) {
      out[inst] = right;
      continue;
    }
    const ids = [...left.ids];
    for (const id of right.ids) if (!ids.includes(id)) ids.push(id);
    const songs = { ...left.songs };
    for (const [id, s] of Object.entries(right.songs)) {
      const prev = songs[id];
      if (!prev || (s.at ?? 0) >= (prev.at ?? 0)) songs[id] = s;
    }
    out[inst] = { ids: ids.filter((id) => songs[id]), songs };
  }
  return out;
}

export function withSong(book: PracticeBook, songId: string, state: PathState): PracticeBook {
  const ids = book.ids.includes(songId) ? book.ids : [...book.ids, songId];
  return { ids, songs: { ...book.songs, [songId]: { ...state, at: Date.now() } } };
}

export function withoutSong(book: PracticeBook, songId: string): PracticeBook {
  const songs = { ...book.songs };
  delete songs[songId];
  return { ids: book.ids.filter((id) => id !== songId), songs };
}

/** The state after moving one hand-step forward or back inside one song. */
export function shiftedPractice(state: PathState, by: number, ctx: { skill: Skill; steps: PathStep[] }): PathState | null {
  const target = state.step + by;
  if (target < 0 || target >= ctx.steps.length) return null;
  return jumpTo(state, target, ctx);
}
