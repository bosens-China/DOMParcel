export interface CanonicalOrderableCapture {
  id: string;
  capturedAt: number;
  batchId?: string;
  batchIndex?: number;
  batchCreatedAt?: number;
}

export interface DetectedMultiCaptureBatch<T extends CanonicalOrderableCapture> {
  batchId: string;
  createdAt: number;
  items: T[];
  /** 该批次最后一条记录在已排序列表中的 0-based 下标 */
  endIndex: number;
}

export interface ActiveMergedBatch<T extends CanonicalOrderableCapture> {
  batchId: string;
  createdAt: number;
  items: T[];
  isPinned: boolean;
}

/**
 * 规整面向界面与提示的短标题：压缩空白、按字数截断（不转义菜单快捷键字符）。
 */
export function formatShortCaptureTitle(raw: string, maxChars = 16): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim() || '未命名网页';
  const chars = Array.from(collapsed);
  return chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : collapsed;
}

/**
 * 统一规范排序：
 * - 不同批次与单页按 `(batchCreatedAt ?? capturedAt)` 倒序（最新在前）；
 * - 同一 `batchId` 内始终按 `batchIndex` 升序，消除并发抓取完成先后导致的乱序。
 */
export function sortCapturesCanonically<T extends CanonicalOrderableCapture>(
  items: readonly T[],
): T[] {
  if (items.length <= 1) return [...items];

  // 先归一化每个 batchId 的基准时间，确保排序比较器严格满足传递性
  const batchGroupTime = new Map<string, number>();
  for (const item of items) {
    if (!item.batchId) continue;
    const candidate = item.batchCreatedAt ?? item.capturedAt;
    const existing = batchGroupTime.get(item.batchId);
    if (existing === undefined || candidate > existing) {
      batchGroupTime.set(item.batchId, candidate);
    }
  }

  const resolveGroupTime = (item: T): number => {
    if (item.batchId) {
      return batchGroupTime.get(item.batchId) ?? item.batchCreatedAt ?? item.capturedAt;
    }
    return item.batchCreatedAt ?? item.capturedAt;
  };

  const resolveGroupKey = (item: T): string => item.batchId ?? `single:${item.id}`;

  return [...items].sort((a, b) => {
    const timeDiff = resolveGroupTime(b) - resolveGroupTime(a);
    if (timeDiff !== 0) return timeDiff;

    const keyA = resolveGroupKey(a);
    const keyB = resolveGroupKey(b);
    if (keyA !== keyB) {
      return keyA < keyB ? -1 : 1;
    }

    const indexA = a.batchIndex ?? Number.MAX_SAFE_INTEGER;
    const indexB = b.batchIndex ?? Number.MAX_SAFE_INTEGER;
    if (indexA !== indexB) return indexA - indexB;

    if (a.capturedAt !== b.capturedAt) return a.capturedAt - b.capturedAt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * 在已按规范顺序排列的列表中查找「最近一个仍有 >= minCount 条有效长图的批次」（Option A）：
 * 后续单独截取一页不会抹掉此前仍有效的多页批次。
 */
export function findLatestMultiCaptureBatch<T extends CanonicalOrderableCapture>(
  orderedItems: readonly T[],
  minCount = 2,
): DetectedMultiCaptureBatch<T> | null {
  const required = Math.max(2, Math.floor(minCount));
  let index = 0;

  while (index < orderedItems.length) {
    const current = orderedItems[index]!;
    if (!current.batchId) {
      index += 1;
      continue;
    }

    const batchId = current.batchId;
    const run: T[] = [current];
    let cursor = index + 1;
    while (cursor < orderedItems.length && orderedItems[cursor]!.batchId === batchId) {
      run.push(orderedItems[cursor]!);
      cursor += 1;
    }

    if (run.length >= required) {
      const createdAt = run[0]!.batchCreatedAt ?? run[0]!.capturedAt;
      return {
        batchId,
        createdAt,
        items: run,
        endIndex: cursor - 1,
      };
    }

    index = cursor;
  }

  return null;
}

/**
 * 解析当前右键合并 PDF 生效的批次：
 * - 若用户手动指定了 `pinnedBatchId` 且该批次仍有 >= minCount 条有效长图，则优先返回该批次（`isPinned: true`）；
 * - 否则回退到最近一个有效多页批次（`isPinned: false`），无则返回 `null`。
 */
export function resolveActiveMergedBatch<T extends CanonicalOrderableCapture>(
  orderedItems: readonly T[],
  pinnedBatchId: string | null | undefined,
  minCount = 2,
): ActiveMergedBatch<T> | null {
  const required = Math.max(2, Math.floor(minCount));
  if (pinnedBatchId) {
    const pinnedItems = orderedItems.filter((item) => item.batchId === pinnedBatchId);
    if (pinnedItems.length >= required) {
      return {
        batchId: pinnedBatchId,
        createdAt: pinnedItems[0]!.batchCreatedAt ?? pinnedItems[0]!.capturedAt,
        items: pinnedItems,
        isPinned: true,
      };
    }
  }

  const latest = findLatestMultiCaptureBatch(orderedItems, required);
  if (!latest) return null;
  return {
    batchId: latest.batchId,
    createdAt: latest.createdAt,
    items: latest.items,
    isPinned: false,
  };
}

/**
 * 计算右键菜单历史子菜单动态上限：`clamp(覆盖最近多页批次所需的可见条数, minLimit, maxLimit)`。
 * 若不存在有效的多页批次（>=2 条），返回 `minLimit`（默认 5）。
 */
export function computeContextMenuHistoryLimit(
  orderedItems: readonly CanonicalOrderableCapture[],
  minLimit = 5,
  maxLimit = 25,
): number {
  const latestBatch = findLatestMultiCaptureBatch(orderedItems, 2);
  if (!latestBatch) {
    return minLimit;
  }
  const visibleCountCoveringBatch = latestBatch.endIndex + 1;
  return Math.min(maxLimit, Math.max(minLimit, visibleCountCoveringBatch));
}
