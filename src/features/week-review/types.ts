import type { components } from '@/api/schema';

type S = components['schemas'];
export type WeekVersion = S['WeekVersionDto'];
export type Validation = S['ValidationDto'];
export type Violation = S['ViolationDto'];
export type RowsPerDay = S['RowsPerDay'];
export type DiffResponse = S['DiffResponse'];
export type DiffItem = S['DiffItem'];
export type Category = DiffItem['category'];
export type PendingChange = S['PendingChange'];
export type ItemChange = S['ItemChange'];
export type ContentBody = S['ContentBody'];
export type ItemInput = S['ItemInput'];
export type BlockInput = S['BlockInput'];
export type DayInput = S['DayInput'];
export type ContentSaved = S['ContentSavedResponse'];
export type DecisionsResponse = S['ChangeDecisionsResponse'];
export type Decision = S['ChangeDecision'];
/** Só o que a tela usa de `CatalogMeta` (o cliente tipa as listas fixas como `number[]`): os formatos e as faixas dos parâmetros. */
export type CatalogMetaFull = { formats: { code: string; labelPt: string; params: { name: string; min: number; max: number }[] }[] };
export type BlockKind = BlockInput['kind'];
export type FormatCode = NonNullable<BlockInput['format']>;
/** `kg` só aparece em item antigo; a API não aceita gravar kg novo. */
export type LoadKind = ItemInput['loadKind'] | 'kg';

/** Item no rascunho local. `key` é estável durante a edição; `id` é o da última leitura (nulo no item novo). */
export interface DraftItem {
  key: string; id: string | null; exerciseId: string; exerciseName: string; exerciseArchived: boolean;
  sets: number | null; reps: number | null; perSide: boolean; durationSec: number | null; restSec?: number | null; distanceM: number | null; calories: number | null;
  loadKind: LoadKind; loadValue: number | null; rpe: number | null; note: string | null;
  change: ItemChange | null; retestRecommended: boolean;
}
export interface DraftBlock {
  key: string; part: number; kind: BlockKind; title: string | null; format: FormatCode | null;
  formatParams: Record<string, number | null>; description: string | null; items: DraftItem[];
}
export interface DraftDay { dayIndex: number; date: string | null; title: string | null; parts: number; blocks: DraftBlock[] }
export type Draft = DraftDay[];

/** As 7 categorias da diferença, na ordem em que aparecem na tela (L-1). */
export const CATEGORIES: readonly Category[] = ['up', 'down', 'swapped', 'added', 'removed', 'same', 'format_order'];
/** Símbolo de cada categoria: a tela nunca depende só da cor. */
export const SYMBOL: Record<Category, string> = { up: '▲', down: '▼', swapped: '⇄', added: '+', removed: '−', same: '=', format_order: '↕' };
export const BLOCK_KINDS: readonly BlockKind[] = ['warmup', 'core', 'skill', 'strength', 'metcon', 'accessory', 'cooldown', 'recovery'];
