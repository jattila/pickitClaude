import { ROW_PADDING_CHANGE, TEXT_SCALE } from '../config/display';
import { useDisplayStore } from '../store/displayStore';

/**
 * The sizes a list row should use, worked out from its ordinary ones. Each
 * kind of row starts from its own, so "Normál" leaves all of them as designed.
 */
export function useRowSizes() {
  const textSize = useDisplayStore((state) => state.textSize);
  const rowSpacing = useDisplayStore((state) => state.rowSpacing);

  return {
    text: (base: number) => ({ fontSize: Math.round(base * TEXT_SCALE[textSize]) }),
    row: (basePadding: number) => ({ paddingVertical: basePadding + ROW_PADDING_CHANGE[rowSpacing] }),
  };
}
