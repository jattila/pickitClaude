import type { ReactElement } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect, Text } from 'react-native-svg';
import type { Store } from '../data/types';

/**
 * A shop's small square icon, drawn on a 24×24 grid and scaled to `size`.
 *
 * The default shops get a drawing of their own, keyed by id so a renamed one
 * keeps it. These are simplified pictures in each chain's colours, not the
 * chains' logos, which would neither read at this size nor be ours to ship.
 * Any other shop gets its initials on a colour picked from its id.
 */
export function StoreIcon({ store, size = 24 }: { store: Store; size?: number }) {
  const drawing = BRAND_DRAWINGS[store.id]?.() ?? initialsDrawing(store);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={store.name}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {drawing}
      </Svg>
    </View>
  );
}

const FULL = { width: 24, height: 24, rx: 5 };
/** Light shops get a hairline so they do not melt into a white row. */
const OUTLINED = { x: 0.5, y: 0.5, width: 23, height: 23, rx: 4.5, stroke: '#D5DAE1', strokeWidth: 1 };

function label(text: string, y: number, fontSize: number, fill: string) {
  return (
    <Text x={12} y={y} fontSize={fontSize} fontWeight="bold" fill={fill} textAnchor="middle">
      {text}
    </Text>
  );
}

/** A fir tree, centred in a white disc. */
const TREE = 'M12 5.6 L16.4 10.9 H14.2 L17.3 15.2 H13.2 V18.3 H10.8 V15.2 H6.7 L9.8 10.9 H7.6 Z';

const BRAND_DRAWINGS: Record<string, () => ReactElement> = {
  aldi: () => (
    <>
      <Rect {...FULL} fill="#0B2A75" />
      {label('ALDI', 12, 7.2, '#FFFFFF')}
      <Rect x={5} y={14.6} width={14} height={1.6} fill="#00B5E2" />
      <Rect x={5} y={16.7} width={14} height={1.6} fill="#FFD100" />
      <Rect x={5} y={18.8} width={14} height={1.6} fill="#F7941D" />
    </>
  ),
  lidl: () => (
    <>
      <Rect {...FULL} fill="#0050AA" />
      <Circle cx={12} cy={12} r={8.6} fill="#FFF000" stroke="#E60A14" strokeWidth={1.2} />
      {label('Lidl', 14.3, 6.4, '#0050AA')}
    </>
  ),
  tesco: () => (
    <>
      <Rect {...OUTLINED} fill="#FFFFFF" />
      {label('TESCO', 12.4, 6.2, '#00539F')}
      {[4, 7.8, 11.6, 15.4, 19.2].map((x) => (
        <Rect key={x} x={x} y={15.4} width={2.6} height={1.5} fill="#EE1C2E" />
      ))}
    </>
  ),
  spar: () => (
    <>
      <Rect {...FULL} fill="#E30613" />
      <Circle cx={12} cy={12} r={8.5} fill="#FFFFFF" />
      <Path d={TREE} fill="#00843D" />
    </>
  ),
  interspar: () => (
    <>
      <Rect {...FULL} fill="#00843D" />
      <Circle cx={12} cy={12} r={8.5} fill="#FFFFFF" stroke="#E30613" strokeWidth={1.2} />
      <Path d={TREE} fill="#00843D" />
    </>
  ),
  auchan: () => (
    <>
      <Rect {...OUTLINED} fill="#FFFFFF" />
      <Path
        d="M3.8 15.2 C7.6 9.6 12.4 7.3 20.4 6.6 C16 9.1 13.9 12.2 13.1 16.8 C10.9 14.1 7.7 13.5 3.8 15.2 Z"
        fill="#E2001A"
      />
      <Path d="M6.5 19.2 H17.5" stroke="#3AAA35" strokeWidth={1.6} strokeLinecap="round" />
    </>
  ),
  cba: () => (
    <>
      <Rect {...FULL} fill="#D6001C" />
      {label('CBA', 15, 8, '#FFFFFF')}
    </>
  ),
  coop: () => (
    <>
      <Rect {...OUTLINED} fill="#FFFFFF" />
      {label('COOP', 13.2, 6.6, '#E30613')}
      <Rect x={5} y={15.6} width={14} height={1.8} rx={0.9} fill="#00923F" />
    </>
  ),
  roni: () => (
    <>
      <Rect {...FULL} fill="#F28C00" />
      {label('RONI', 14.4, 6.8, '#FFFFFF')}
    </>
  ),
  penny: () => (
    <>
      <Rect {...FULL} fill="#CD1719" />
      {label('PENNY', 14.2, 5.8, '#FFFFFF')}
    </>
  ),
  dm: () => (
    <>
      <Rect {...OUTLINED} fill="#FFFFFF" />
      <Path d="M6 11 A6 6 0 0 1 18 11" stroke="#FFC800" strokeWidth={2.2} fill="none" />
      <Path d="M8.6 11 A3.4 3.4 0 0 1 15.4 11" stroke="#E2001A" strokeWidth={1.4} fill="none" />
      {label('dm', 18.6, 8.6, '#1E3C8C')}
    </>
  ),
  rossmann: () => (
    <>
      <Rect {...FULL} fill="#C8102E" />
      <Circle cx={12} cy={12} r={7.6} fill="none" stroke="#FFFFFF" strokeWidth={1.2} />
      {label('R', 15.4, 9.6, '#FFFFFF')}
    </>
  ),
};

const PALETTE = ['#5C6BC0', '#26A69A', '#EF6C00', '#8D6E63', '#7E57C2', '#00897B', '#C2185B', '#546E7A'];

/** The same colour for a shop on every phone, since it comes from the id. */
function colorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

/** "Bio bolt" → "BB", "Príma" → "PR". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toLocaleUpperCase('hu');
}

function initialsDrawing(store: Store): ReactElement {
  return (
    <>
      <Rect {...FULL} fill={colorFor(store.id)} />
      {label(initials(store.name), 15.2, 8.6, '#FFFFFF')}
    </>
  );
}
