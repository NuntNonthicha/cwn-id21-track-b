/**
 * Submit-time batch checks (block B04) — G1 · G2 · G3 before the transaction, G6 inside it.
 * Implementation lives in rules.ts; this module is the entry point named in BUGS-SECRET.md (BUG-03 checkCapacity).
 *
 * Usage in POST /api/batches (DESIGN.md §3.1):
 *   const v = validateBatch(files, urgent);            // 422 when !v.ok, nothing saved
 *   BEGIN; LOCK TABLE items IN SHARE ROW EXCLUSIVE MODE;
 *   const p = count of urgent=false AND status IN ('QUEUED','PROCESSING');
 *   const c = checkCapacity(p, files.length, urgent);  // 429 + Retry-After: c.retryAfter when !c.ok → ROLLBACK
 */
export {
  validateBatch,
  checkBatchSize,
  checkFile,
  checkFileSize,
  checkUrgent,
  detectImageType,
  checkCapacity,
  retryAfterSeconds,
  G1_MAX_FILES,
  G2_MAX_BYTES,
  G3_MAX_URGENT_FILES,
  G6_CAPACITY,
} from './rules';
export type { UploadedFile, RuleResult, CapacityResult, ImageKind } from './rules';
