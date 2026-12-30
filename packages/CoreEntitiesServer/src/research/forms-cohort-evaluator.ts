/**
 * Workstream 1 (Phase 7) — FormsCohort Uniqueness Evaluator (spec §3.3.3).
 *
 * Strictly enforces:
 * - Human answers are compared ONLY with Human answers; Simulated ONLY with eligible Simulated
 *   answers inside the same study and condition.
 * - Top-K nearest-neighbor selection over embeddings (default K = 10).
 * - Blinded pairwise judging with deterministic randomized presentation order (never exposes
 *   author, model identity, prior scores, or origin).
 * - Incremental cache keyed by `AnswerHash + NeighborSetHash + JudgeConfigHash`.
 * - Records `PopulationSize` and `JudgedCount` explicitly on every result.
 */
import { createHash } from 'node:crypto';
import { BaseSingleton } from '@memberjunction/global';
import {
  BuildCohortPartitionKey,
  type CohortPartitionInput,
  type FormResponseOrigin,
} from '@mj-biz-apps/forms-entities';

/** Default top-K nearest neighbors submitted to the blinded pairwise uniqueness judge. */
export const DEFAULT_COHORT_TOP_K_NEIGHBORS = 10; // Spec §3.3.3 / mockup: embedding top-10 neighbors

/** One answer eligible for Cohort Uniqueness evaluation. */
export interface CohortCandidateAnswer {
  AnswerID: string;
  ResponseID: string;
  Origin: FormResponseOrigin;
  StudyID: string | null;
  ConditionKey: string | null;
  ArmKey: string | null;
  Text: string;
  Embedding?: number[];
}

/** Blinded pairwise comparison prompt handed to the judge (zero identifying metadata). */
export interface BlindedPairwiseInput {
  AnswerFirst: string;
  AnswerSecond: string;
}

/** Judge verdict on how distinct AnswerFirst is relative to AnswerSecond (0..1). */
export interface BlindedPairwiseJudgeResult {
  DistinctivenessScore: number;
  Rationale: string;
}

/** Pluggable blinded judge contract. */
export interface IBlindedCohortJudge {
  JudgePair(input: BlindedPairwiseInput): Promise<BlindedPairwiseJudgeResult>;
}

/** Pluggable embedding provider contract. */
export interface ICohortEmbeddingProvider {
  EmbedTexts(texts: ReadonlyArray<string>): Promise<number[][]>;
}

/** Cached cohort judgment result keyed by `AnswerHash:NeighborSetHash:JudgeConfigHash`. */
export interface CohortCachedJudgment {
  CacheKey: string;
  UniquenessScore: number;
  Rationale: string;
  JudgedNeighborsCount: number;
}

/** Per-answer uniqueness outcome returned by a cohort refresh. */
export interface CohortAnswerScore {
  AnswerID: string;
  PartitionKey: string;
  UniquenessScore: number;
  Percentile: number;
  PopulationSize: number;
  JudgedCount: number;
  CacheHit: boolean;
  Rationale: string;
  CutoffAt: string;
  MethodVersion: string;
}

/** Batch execution summary for a cohort uniqueness refresh. */
export interface CohortRefreshReport {
  PartitionKey: string;
  Origin: FormResponseOrigin;
  PopulationSize: number;
  CacheHits: number;
  FreshJudgments: number;
  CutoffAt: string;
  MethodVersion: string;
  Scores: CohortAnswerScore[];
}

export class FormsCohortUniquenessEngine extends BaseSingleton<FormsCohortUniquenessEngine> {
  public static get Instance(): FormsCohortUniquenessEngine {
    return super.getInstance<FormsCohortUniquenessEngine>();
  }

  /**
   * Computes blinded nearest-neighbor uniqueness scores within ONE strict origin partition.
   * Refuses mixed-origin candidate pools outright.
   */
  public async EvaluateCohort(input: {
    Partition: CohortPartitionInput;
    Candidates: ReadonlyArray<CohortCandidateAnswer>;
    JudgeConfigHash: string;
    EmbeddingProvider?: ICohortEmbeddingProvider;
    Judge: IBlindedCohortJudge;
    Cache?: Map<string, CohortCachedJudgment>;
    TopK?: number;
    Seed?: number;
    CutoffAt?: string;
  }): Promise<CohortRefreshReport> {
    const partitionKey = BuildCohortPartitionKey(input.Partition);
    assertSingleOriginPool(input.Partition, input.Candidates);

    const cutoffAt = input.CutoffAt ?? new Date().toISOString();
    const methodVersion = 'FormsCohort-v1.0';
    const topK = input.TopK ?? DEFAULT_COHORT_TOP_K_NEIGHBORS;
    const cache = input.Cache ?? new Map<string, CohortCachedJudgment>();

    if (input.Candidates.length === 0) {
      return {
        PartitionKey: partitionKey,
        Origin: input.Partition.Origin,
        PopulationSize: 0,
        CacheHits: 0,
        FreshJudgments: 0,
        CutoffAt: cutoffAt,
        MethodVersion: methodVersion,
        Scores: [],
      };
    }

    const embeddings = await resolveEmbeddings(input.Candidates, input.EmbeddingProvider);
    const answerHashes = input.Candidates.map((c) => sha256Short(c.Text.trim()));

    const rawScores: Array<{
      AnswerID: string;
      UniquenessScore: number;
      JudgedCount: number;
      CacheHit: boolean;
      Rationale: string;
    }> = [];

    let cacheHits = 0;
    let freshJudgments = 0;

    for (let i = 0; i < input.Candidates.length; i++) {
      const candidate = input.Candidates[i];
      const neighborIndices = selectTopKNeighbors(i, embeddings, topK);
      const neighborHash = sha256Short(
        neighborIndices.map((idx) => answerHashes[idx]).sort().join(','),
      );
      const cacheKey = `${answerHashes[i]}:${neighborHash}:${input.JudgeConfigHash}`;
      const cached = cache.get(cacheKey);
      if (cached) {
        cacheHits++;
        rawScores.push({
          AnswerID: candidate.AnswerID,
          UniquenessScore: cached.UniquenessScore,
          JudgedCount: cached.JudgedNeighborsCount,
          CacheHit: true,
          Rationale: cached.Rationale,
        });
        continue;
      }

      if (neighborIndices.length === 0) {
        rawScores.push({
          AnswerID: candidate.AnswerID,
          UniquenessScore: 1,
          JudgedCount: 0,
          CacheHit: false,
          Rationale: 'Sole answer in partition.',
        });
        continue;
      }

      const judged = await judgeAgainstNeighbors(
        candidate.Text,
        neighborIndices.map((idx) => input.Candidates[idx].Text),
        input.Judge,
        (input.Seed ?? 20261229) + i * 31,
      );
      freshJudgments++;
      cache.set(cacheKey, {
        CacheKey: cacheKey,
        UniquenessScore: judged.score,
        Rationale: judged.rationale,
        JudgedNeighborsCount: neighborIndices.length,
      });
      rawScores.push({
        AnswerID: candidate.AnswerID,
        UniquenessScore: judged.score,
        JudgedCount: neighborIndices.length,
        CacheHit: false,
        Rationale: judged.rationale,
      });
    }

    const allValues = rawScores.map((s) => s.UniquenessScore);
    const scores: CohortAnswerScore[] = rawScores.map((entry) => ({
      AnswerID: entry.AnswerID,
      PartitionKey: partitionKey,
      UniquenessScore: entry.UniquenessScore,
      Percentile: computePercentile(entry.UniquenessScore, allValues),
      PopulationSize: input.Candidates.length,
      JudgedCount: entry.JudgedCount,
      CacheHit: entry.CacheHit,
      Rationale: entry.Rationale,
      CutoffAt: cutoffAt,
      MethodVersion: methodVersion,
    }));

    return {
      PartitionKey: partitionKey,
      Origin: input.Partition.Origin,
      PopulationSize: input.Candidates.length,
      CacheHits: cacheHits,
      FreshJudgments: freshJudgments,
      CutoffAt: cutoffAt,
      MethodVersion: methodVersion,
      Scores: scores,
    };
  }
}

function normalizePartitionToken(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function assertSingleOriginPool(
  partition: CohortPartitionInput,
  candidates: ReadonlyArray<CohortCandidateAnswer>,
): void {
  const expectedArm = normalizePartitionToken(partition.ArmKey);
  const expectedCondition = normalizePartitionToken(partition.ConditionKey);
  for (const c of candidates) {
    if (c.Origin !== partition.Origin) {
      throw new Error(
        `Cohort partition violation: candidate ${c.AnswerID} has Origin '${c.Origin}', expected '${partition.Origin}'. Human and Simulated answers may never share a cohort.`,
      );
    }
    if (partition.Origin === 'Simulated' && c.StudyID !== partition.StudyID) {
      throw new Error(
        `Cohort partition violation: simulated candidate ${c.AnswerID} belongs to StudyID '${c.StudyID}', expected '${partition.StudyID}'.`,
      );
    }
    if (normalizePartitionToken(c.ArmKey) !== expectedArm) {
      throw new Error(
        `Cohort partition violation: candidate ${c.AnswerID} has ArmKey '${c.ArmKey ?? ''}', expected '${partition.ArmKey ?? ''}'.`,
      );
    }
    if (normalizePartitionToken(c.ConditionKey) !== expectedCondition) {
      throw new Error(
        `Cohort partition violation: candidate ${c.AnswerID} has ConditionKey '${c.ConditionKey ?? ''}', expected '${partition.ConditionKey ?? ''}'.`,
      );
    }
  }
}

async function resolveEmbeddings(
  candidates: ReadonlyArray<CohortCandidateAnswer>,
  provider?: ICohortEmbeddingProvider,
): Promise<number[][]> {
  if (candidates.every((c) => Array.isArray(c.Embedding) && c.Embedding.length > 0)) {
    return candidates.map((c) => c.Embedding!);
  }
  if (provider) {
    return provider.EmbedTexts(candidates.map((c) => c.Text));
  }
  return candidates.map((c) => lexicalVector(c.Text));
}

/** Deterministic token-frequency fallback vector when external embeddings are not supplied. */
function lexicalVector(text: string): number[] {
  const buckets = new Array<number>(64).fill(0);
  const tokens = text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  for (const token of tokens) {
    let hash = 0;
    for (let i = 0; i < token.length; i++) {
      hash = (hash * 31 + token.charCodeAt(i)) >>> 0;
    }
    buckets[hash % 64] += 1;
  }
  return buckets;
}

function selectTopKNeighbors(
  targetIdx: number,
  embeddings: ReadonlyArray<number[]>,
  topK: number,
): number[] {
  const scored: Array<{ idx: number; sim: number }> = [];
  for (let i = 0; i < embeddings.length; i++) {
    if (i === targetIdx) continue;
    scored.push({ idx: i, sim: cosineSimilarity(embeddings[targetIdx], embeddings[i]) });
  }
  scored.sort((a, b) => b.sim - a.sim || a.idx - b.idx);
  return scored.slice(0, topK).map((s) => s.idx);
}

async function judgeAgainstNeighbors(
  targetText: string,
  neighbors: ReadonlyArray<string>,
  judge: IBlindedCohortJudge,
  seed: number,
): Promise<{ score: number; rationale: string }> {
  let scoreSum = 0;
  const rationales: string[] = [];
  for (let i = 0; i < neighbors.length; i++) {
    // Deterministic coin flip randomizes presentation order to prevent position bias.
    const swap = ((seed + i * 17) & 1) === 1;
    const pair: BlindedPairwiseInput = swap
      ? { AnswerFirst: neighbors[i], AnswerSecond: targetText }
      : { AnswerFirst: targetText, AnswerSecond: neighbors[i] };
    const verdict = await judge.JudgePair(pair);
    scoreSum += Math.min(1, Math.max(0, verdict.DistinctivenessScore));
    if (rationales.length < 2 && verdict.Rationale.trim()) {
      rationales.push(verdict.Rationale.trim());
    }
  }
  const mean = Math.round((scoreSum / neighbors.length) * 1_000_000) / 1_000_000;
  return {
    score: mean,
    rationale: rationales.join(' | ') || `Judged against ${neighbors.length} nearest neighbors.`,
  };
}

function cosineSimilarity(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function computePercentile(value: number, allValues: ReadonlyArray<number>): number {
  if (allValues.length === 0) return 0;
  const belowOrEqual = allValues.filter((v) => v <= value).length;
  return Math.round((belowOrEqual / allValues.length) * 100);
}

function sha256Short(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 24);
}
