export type DiffLine = {
  type: 'same' | 'add' | 'remove';
  text: string;
  oldLine: number | null;
  newLine: number | null;
};

export function createLineDiff(before: string, after: string): DiffLine[] {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  const steps: DiffLine[] = [];
  const prefix = Array.from({ length: oldLines.length + 1 }, () => Array<number>(newLines.length + 1).fill(0));

  for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex -= 1) {
    for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex -= 1) {
      prefix[oldIndex][newIndex] = oldLines[oldIndex] === newLines[newIndex]
        ? prefix[oldIndex + 1][newIndex + 1] + 1
        : Math.max(prefix[oldIndex + 1][newIndex], prefix[oldIndex][newIndex + 1]);
    }
  }

  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldLines.length || newIndex < newLines.length) {
    if (oldIndex < oldLines.length && newIndex < newLines.length && oldLines[oldIndex] === newLines[newIndex]) {
      steps.push({ type: 'same', text: oldLines[oldIndex], oldLine: oldIndex + 1, newLine: newIndex + 1 });
      oldIndex += 1;
      newIndex += 1;
    } else if (newIndex < newLines.length && (oldIndex === oldLines.length || prefix[oldIndex][newIndex + 1] >= prefix[oldIndex + 1][newIndex])) {
      steps.push({ type: 'add', text: newLines[newIndex], oldLine: null, newLine: newIndex + 1 });
      newIndex += 1;
    } else {
      steps.push({ type: 'remove', text: oldLines[oldIndex], oldLine: oldIndex + 1, newLine: null });
      oldIndex += 1;
    }
  }
  return steps;
}
